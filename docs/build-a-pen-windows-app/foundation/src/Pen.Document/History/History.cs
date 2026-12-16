namespace Pen.Document.History;

/// <summary>One undoable step. Do and Undo must each restore exactly the state the other left.</summary>
public interface IUndoable
{
    string Label { get; }
    void Do();
    void Undo();
    /// <summary>Bytes this step keeps alive (pixels before and after, data); counted against the history's budget.</summary>
    long MemoryBytes => 0;
    /// <summary>Called when the step leaves the history for good (evicted, or dropped by a new branch).</summary>
    void Discard() { }
}

/// <summary>A step made of a list from a delegate pair: for settings changes and structure edits.</summary>
public sealed class DelegateCommand(string label, Action @do, Action undo, long memoryBytes = 0) : IUndoable
{
    public string Label => label;
    public void Do() => @do();
    public void Undo() => undo();
    public long MemoryBytes => memoryBytes;
}

/// <summary>Several steps undone and redone as one (a transaction's result).</summary>
public sealed class CompoundCommand(string label, IReadOnlyList<IUndoable> steps) : IUndoable
{
    public string Label => label;
    public IReadOnlyList<IUndoable> Steps => steps;
    public void Do() { foreach (var s in steps) s.Do(); }
    public void Undo() { for (int i = steps.Count - 1; i >= 0; i--) steps[i].Undo(); }
    public long MemoryBytes => steps.Sum(s => s.MemoryBytes);
    public void Discard() { foreach (var s in steps) s.Discard(); }
}

/// <summary>Where a save began: the file holds the document at this history position.</summary>
public readonly record struct SaveTicket(long Position);

/// <summary>
/// A document's undo history. Each position is named by the identity of the step that leads
/// to it (or the base), never by how deep it is, so "unsaved" follows the history exactly:
/// undo back to the saved position and the document is saved; undo past it and do something
/// new, and it stays unsaved whatever is undone or redone, until the next save. Saving is in
/// two halves (<see cref="BeginSave"/>, <see cref="FinishSave"/>) because the artist may keep
/// painting while the file is written. A budget (bytes and steps) evicts the oldest steps.
/// </summary>
public sealed class UndoHistory
{
    readonly List<(long Id, IUndoable Step)> _steps = [];
    long _nextId = 1;
    long _baseId;              // the position before the oldest kept step
    long _savedPosition;       // a new document matches its (non-existent) file: closing it loses nothing
    Transaction? _open;

    public UndoHistory(long budgetBytes = 512L << 20, int maxSteps = 200)
    {
        BudgetBytes = budgetBytes; MaxSteps = maxSteps;
        _baseId = _savedPosition = 0;
    }

    public long BudgetBytes { get; set; }
    public int MaxSteps { get; set; }
    /// <summary>How many steps are done (the rest can be redone).</summary>
    public int Index { get; private set; }
    public int Count => _steps.Count;
    public IReadOnlyList<IUndoable> Steps => _steps.Select(s => s.Step).ToList();
    public bool CanUndo => Index > 0 && _open == null;
    public bool CanRedo => Index < _steps.Count && _open == null;
    public string? UndoLabel => CanUndo ? _steps[Index - 1].Step.Label : null;
    public string? RedoLabel => CanRedo ? _steps[Index].Step.Label : null;
    public long MemoryBytes => _steps.Sum(s => s.Step.MemoryBytes);

    /// <summary>The identity of the current position.</summary>
    public long Position => Index == 0 ? _baseId : _steps[Index - 1].Id;
    /// <summary>The document differs from its file (or, never saved, from empty).</summary>
    public bool Dirty => Position != _savedPosition;
    /// <summary>Raised after every change of position or content of the history.</summary>
    public event Action? Changed;

    /// <summary>Does the step and records it.</summary>
    public void Run(IUndoable step) { step.Do(); Push(step); }

    /// <summary>Records a step that has already been done (a stroke painted live, then committed).</summary>
    public void Push(IUndoable step)
    {
        if (_open != null) { _open.Add(step); return; }
        for (int i = _steps.Count - 1; i >= Index; i--) _steps[i].Step.Discard();
        _steps.RemoveRange(Index, _steps.Count - Index);
        _steps.Add((_nextId++, step));
        Index++;
        Evict();
        Changed?.Invoke();
    }

    public bool Undo()
    {
        if (!CanUndo) return false;
        _steps[--Index].Step.Undo();
        Changed?.Invoke();
        return true;
    }

    public bool Redo()
    {
        if (!CanRedo) return false;
        _steps[Index++].Step.Do();
        Changed?.Invoke();
        return true;
    }

    void Evict()
    {
        while (_steps.Count > 1 && Index > 1 && (_steps.Count > MaxSteps || MemoryBytes > BudgetBytes))
        {
            var (id, s) = _steps[0];
            _steps.RemoveAt(0); Index--;
            _baseId = id;
            s.Discard();
        }
    }

    public SaveTicket BeginSave() => new(Position);
    /// <summary>The file now holds the position the save began at, not wherever the history has got to since.</summary>
    public void FinishSave(SaveTicket t) { _savedPosition = t.Position; Changed?.Invoke(); }
    /// <summary>Marks the current position as what the file holds (after opening a file).</summary>
    public void MarkSaved() => FinishSave(BeginSave());
    /// <summary>Marks the document as matching no position (a recovered document, a failed read of the file).</summary>
    public void MarkUnsaved() { _savedPosition = -1; Changed?.Invoke(); }

    /// <summary>Starts a transaction: steps pushed or run until it is committed become one step. Disposing it
    /// without committing undoes them (Cancel). Transactions nest: an inner one becomes one step of the outer.</summary>
    public Transaction Begin(string label)
    {
        var t = new Transaction(this, label, _open);
        _open = t;
        return t;
    }

    public void Clear()
    {
        bool wasDirty = Dirty;
        foreach (var s in _steps) s.Step.Discard();
        _steps.Clear(); Index = 0; _baseId = _nextId++; _savedPosition = wasDirty ? -1 : _baseId;
        Changed?.Invoke();
    }

    public sealed class Transaction : IDisposable
    {
        readonly UndoHistory _h;
        readonly Transaction? _outer;
        readonly List<IUndoable> _steps = [];
        bool _closed;
        internal Transaction(UndoHistory h, string label, Transaction? outer) { _h = h; Label = label; _outer = outer; }
        public string Label { get; }
        public int Count => _steps.Count;
        internal void Add(IUndoable s) => _steps.Add(s);
        public void Run(IUndoable s) { s.Do(); _steps.Add(s); }

        /// <summary>Records the steps as one. An empty transaction records nothing.</summary>
        public void Commit()
        {
            if (_closed) throw new InvalidOperationException("The transaction is already closed.");
            _closed = true; _h._open = _outer;
            if (_steps.Count == 0) return;
            _h.Push(_steps.Count == 1 ? _steps[0] : new CompoundCommand(Label, _steps.ToList()));
        }

        /// <summary>Undoes every step, newest first, and records nothing.</summary>
        public void Cancel()
        {
            if (_closed) return;
            _closed = true; _h._open = _outer;
            for (int i = _steps.Count - 1; i >= 0; i--) { _steps[i].Undo(); _steps[i].Discard(); }
        }

        public void Dispose() => Cancel();
    }
}
