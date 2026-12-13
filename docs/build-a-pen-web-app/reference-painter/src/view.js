// The view: where the document appears on screen.
//
// Two coordinate systems:
//   view pixels      device pixels of the view canvas, (0, 0) at its top-left corner
//   document pixels  pixels of the picture being painted, (0, 0) at its top-left corner
//
// The view maps document pixels to view pixels in this order: flip (mirror left to
// right), scale by the zoom, rotate, then move by the pan:
//
//   view = pan + R(angle) * zoom * F * doc         F = mirror in x (flipped), in y (flippedV)
//
// "Zoom 1" (100%) means one document pixel per DEVICE pixel, not per CSS pixel. At a
// 225% display scale, a 300 x 200 picture at 100% covers 300 x 200 device pixels.
//
// Everything the pen reports is in view pixels (after Layer 3's mapping from client
// coordinates). screenToDoc turns it into document pixels; nothing else should.

export class View {
  constructor() {
    this.zoom = 1;
    this.angle = 0;        // radians, clockwise on screen (canvas y points down)
    this.flipped = false;  // mirrored left to right
    this.flippedV = false; // mirrored top to bottom
    this.panX = 0; this.panY = 0;
  }

  // The 2 x 2 part of the mapping (no pan), as [a, b, c, d] for
  //   vx = a * dx + c * dy,  vy = b * dx + d * dy
  // which is the order canvas setTransform(a, b, c, d, e, f) uses.
  linear() {
    const cos = Math.cos(this.angle), sin = Math.sin(this.angle), fx = this.flipped ? -1 : 1, fy = this.flippedV ? -1 : 1;
    return [cos * this.zoom * fx, sin * this.zoom * fx, -sin * this.zoom * fy, cos * this.zoom * fy];
  }

  // The rotation is "square" when it is a whole number of quarter turns. Only then
  // can document pixels line up with device pixels.
  get square() {
    const q = this.angle / (Math.PI / 2);
    return Math.abs(q - Math.round(q)) < 1e-9;
  }

  docToScreen(x, y) {
    const [a, b, c, d] = this.linear();
    return { x: this.panX + a * x + c * y, y: this.panY + b * x + d * y };
  }

  screenToDoc(x, y) {
    const [a, b, c, d] = this.linear();
    const det = a * d - b * c;
    const vx = x - this.panX, vy = y - this.panY;
    return { x: (d * vx - c * vy) / det, y: (-b * vx + a * vy) / det };
  }

  // The canvas 2D transform for drawing the document into the view.
  transform() {
    const [a, b, c, d] = this.linear();
    return [a, b, c, d, this.panX, this.panY];
  }

  // Change zoom, angle or flip while keeping the document point under (sx, sy) where
  // it is. Zooming and rotating "about the cursor" is this, and it is where a pan
  // computed the obvious way drifts.
  setAbout(sx, sy, { zoom = this.zoom, angle = this.angle, flipped = this.flipped, flippedV = this.flippedV }) {
    const p = this.screenToDoc(sx, sy);
    this.zoom = zoom; this.angle = angle; this.flipped = flipped; this.flippedV = flippedV;
    const q = this.docToScreen(p.x, p.y);
    this.panX += sx - q.x; this.panY += sy - q.y;
    this.snap();
  }

  panBy(dx, dy) { this.panX += dx; this.panY += dy; this.snap(); }

  // At a square rotation and a whole-number zoom (100%, 200%, ...), document pixels can
  // land exactly on device pixels. Two things each make that happen:
  //   * a pan that is a whole number of device pixels, so every pixel lines up; and
  //   * nearest-neighbour sampling, which copies one document pixel to each device pixel
  //     even when the pan is fractional (the picture just shifts by under a pixel).
  // With smoothing on and a fractional pan, say 10.5 at 100%, every device pixel mixes
  // two document pixels and the picture blurs. This reference does both: it rounds the
  // pan here, and smoothing() turns smoothing off. Kleki also does both.
  snap() {
    if (this.square && Number.isInteger(this.zoom)) {
      this.panX = Math.round(this.panX); this.panY = Math.round(this.panY);
    }
  }

  // How the document is resampled for display. This reference's choice:
  //   zoomed in (zoom >= 1) at a square rotation: nearest neighbour, so document pixels
  //     show as crisp squares; at exactly 100% it copies pixels unchanged.
  //   zoomed out (zoom < 1): smoothing, so fine detail does not shimmer or alias.
  //   rotated by other angles: smoothing below 200%, nearest from 200% up (squares with
  //     jagged edges rather than a blur; it is a trade-off, not a rule).
  // Other apps choose differently. Kleki smooths everywhere below 400% except at
  // exactly 100% unrotated. Krita leaves it to a setting.
  smoothing() {
    if (this.zoom < 1) return true;
    if (this.square) return false;
    return this.zoom < 2;
  }

  // The pen's tilt direction is reported on screen. A brush that uses it works in the
  // document, so turn the direction by the inverse of the view: undo the rotation, then
  // mirror if flipped. Zoom does not change a direction. The amount of tilt (altitude)
  // is unchanged.
  screenAngleToDoc(azimuth) {
    let a = azimuth - this.angle;
    if (this.flipped) a = Math.PI - a;      // mirrored left to right
    if (this.flippedV) a = -a;              // mirrored top to bottom
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  // Barrel rotation (twist) is an angle on screen too, in degrees clockwise: the same rule.
  screenTwistToDoc(twistDeg) {
    const a = this.screenAngleToDoc(twistDeg * Math.PI / 180) * 180 / Math.PI;
    return ((a % 360) + 360) % 360;
  }
}

// Tilt as the browser reports it (tiltX, tiltY in degrees, -90..90) to azimuth (radians,
// 0 pointing right, clockwise on screen) and altitude (radians, pi/2 upright).
// The same conversion the Pointer Events spec gives for azimuthAngle and altitudeAngle.
export function tiltToAzimuthAltitude(tiltXDeg, tiltYDeg) {
  const tx = tiltXDeg * Math.PI / 180, ty = tiltYDeg * Math.PI / 180;
  if (tiltXDeg === 0 && tiltYDeg === 0) return { azimuth: 0, altitude: Math.PI / 2 };
  const tanX = Math.tan(tx), tanY = Math.tan(ty);
  let azimuth = Math.atan2(tanY, tanX);
  if (azimuth < 0) azimuth += 2 * Math.PI;
  const altitude = Math.atan(1 / Math.hypot(tanX, tanY));
  return { azimuth, altitude };
}
