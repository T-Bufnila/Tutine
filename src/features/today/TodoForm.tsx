import { useState } from "react";
import { Modal, ModalActions } from "../../components/Modal";
import { useHintedLabel, useShortcut } from "../../hooks/useShortcuts";

interface TodoFormValues {
  title: string;
  durationMinutes: number;
}

const MAX_MINUTES = 24 * 60;

interface TodoFormProps {
  title: string;
  initial?: TodoFormValues;
  onSave: (values: TodoFormValues) => void;
  onClose: () => void;
}

export function TodoForm({ title, initial, onSave, onClose }: TodoFormProps) {
  const [name, setName] = useState(initial?.title ?? "");
  const [minutes, setMinutes] = useState(initial?.durationMinutes ? String(initial.durationMinutes) : "");

  const trimmed = minutes.trim();
  const parsed = Number(trimmed);
  const invalidMinutes = trimmed !== "" && (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_MINUTES);
  const canSave = name.trim() !== "" && !invalidMinutes;

  const submit = () => {
    if (!canSave) return;
    onSave({ title: name.trim(), durationMinutes: trimmed === "" ? 0 : parsed });
    onClose();
  };

  const saveTitle = useHintedLabel("Save", "save");
  useShortcut("save", submit, { inDialog: true });

  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted small form-note">Temp todos only exist for today and are removed at midnight.</p>
      <label className="field">
        <span>Title</span>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder="What needs doing today?"
        />
      </label>
      <label className="field">
        <span>Minutes needed (optional)</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_MINUTES}
          step={1}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder="e.g. 25"
        />
      </label>
      {invalidMinutes ? <p className="error">Enter a whole number of minutes, from 1 to {MAX_MINUTES}.</p> : null}
      <ModalActions>
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" title={saveTitle} disabled={!canSave} onClick={submit}>
          Save
        </button>
      </ModalActions>
    </Modal>
  );
}
