import type { ReactNode } from "react";
import { CheckButton } from "../../components/CheckButton";
import { TagLabel } from "../../components/TagLabel";
import { fmtDuration, fmtRange } from "../../lib/time";
import type { Tag, Todo } from "../../lib/types";

interface TodoItemProps {
  todo: Todo;
  tag: Tag | undefined;
  use24h: boolean;
  current: boolean;
  onToggle: () => void;
  /** Extra buttons shown before the checkbox (e.g. edit / delete). */
  actions?: ReactNode;
}

export function TodoItem({ todo, tag, use24h, current, onToggle, actions }: TodoItemProps) {
  const classes = ["todo", todo.done ? "done" : "", current && !todo.done ? "current" : ""].join(" ");
  const time =
    todo.durationMinutes > 0 ? fmtDuration(todo.durationMinutes) : fmtRange(todo.startTime, todo.endTime, use24h);

  return (
    <li className={classes}>
      <div className="todo-main">
        <div className="todo-text">
          <span className="todo-title">{todo.title}</span>
          {todo.note ? <span className="todo-note">{todo.note}</span> : null}
        </div>
        {todo.kind === "custom" ? <span className="badge temp">Temp</span> : null}
      </div>
      <TagLabel tag={tag} />
      <span className="time">{time}</span>
      {actions ? <span className="actions">{actions}</span> : null}
      <CheckButton checked={todo.done} onToggle={onToggle} />
    </li>
  );
}
