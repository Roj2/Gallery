import type { DropdownOption } from "./Dropdown";
import type { SortKey } from "../sort";

export const SORT_OPTIONS: DropdownOption<SortKey>[] = [
  { value: "date-desc", label: "Newest first" },
  { value: "date-asc", label: "Oldest first" },
  { value: "name-asc", label: "Name (A→Z)" },
  { value: "name-desc", label: "Name (Z→A)" },
  { value: "size-desc", label: "Largest first" },
  { value: "size-asc", label: "Smallest first" },
];

export function TopButton(props: {
  title: string;
  badge?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      data-tip={props.title}
      aria-label={props.title.replace(/ \(.*\)$/, "")}
      onClick={props.onClick}
      className="icon-btn"
    >
      <span className="relative">
        {props.children}
        {props.badge && (
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-bg" />
        )}
      </span>
    </button>
  );
}

export function SheetTitle(props: { title: string; detail: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[17px] font-semibold">{props.title}</div>
      <div className="truncate text-[13px] text-muted">{props.detail}</div>
    </div>
  );
}
