import {
  AppWindow,
  ArrowSquareOut,
  ClipboardText,
  Copy,
  Folder,
  Heart,
  PencilSimple,
  PencilSimpleLine,
  Trash,
} from "@phosphor-icons/react";
import { formatSize, openWithDialog, revealInExplorer, type ImageFile } from "../platform/api";
import { SheetTitle } from "../ui/controls";
import { Sheet, SheetItem } from "../ui/Sheet";

type PhotoActions = {
  photo: ImageFile;
  onClose: () => void;
  onEdit: () => void;
  onRename: () => void;
  onCopyPath: () => void;
  onCopyFolder: () => void;
  onDelete: () => void;
};

export function PhotoMenu(
  props: PhotoActions & {
    at: { x: number; y: number };
    favourite: boolean;
    onFavourite: () => void;
    onCopyImage: () => void;
  }
) {
  return (
    <div
      className="fixed inset-0 z-40"
      onClick={props.onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        props.onClose();
      }}
    >
      <div
        className="menu dropdown-menu absolute z-50 w-64"
        style={{
          left: Math.min(props.at.x, window.innerWidth - 264),
          top: Math.min(props.at.y, window.innerHeight - 320),
        }}
      >
        <MenuItem
          icon={<Heart size={14} weight={props.favourite ? "fill" : "regular"} className={props.favourite ? "text-fuchsia-500" : ""} />}
          onClick={props.onFavourite}
          shortcut="F"
        >
          {props.favourite ? "Unfavourite" : "Favourite"}
        </MenuItem>
        <MenuItem icon={<PencilSimple size={14} />} onClick={props.onEdit} shortcut="E">
          Edit
        </MenuItem>
        <MenuItem icon={<Copy size={14} />} onClick={props.onCopyImage} shortcut="Ctrl+C">
          Copy image
        </MenuItem>
        <MenuSep />
        <MenuItem
          icon={<ClipboardText size={14} />}
          onClick={props.onCopyPath}
          shortcut="Ctrl+Shift+C"
        >
          Copy file path
        </MenuItem>
        <MenuItem
          icon={<Folder size={14} />}
          onClick={props.onCopyFolder}
          shortcut="Ctrl+Alt+C"
        >
          Copy folder path
        </MenuItem>
        <MenuItem
          icon={<ArrowSquareOut size={14} />}
          onClick={() => revealInExplorer(props.photo.path)}
          shortcut="Ctrl+Shift+E"
        >
          Show in Explorer
        </MenuItem>
        <MenuItem
          icon={<AppWindow size={14} />}
          onClick={() => openWithDialog(props.photo.path)}
          shortcut="Ctrl+Shift+O"
        >
          Open with…
        </MenuItem>
        <MenuSep />
        <MenuItem
          icon={<PencilSimpleLine size={14} />}
          onClick={props.onRename}
          shortcut="F2"
        >
          Rename
        </MenuItem>
        <MenuItem icon={<Trash size={14} />} danger onClick={props.onDelete} shortcut="Del">
          Delete
        </MenuItem>
      </div>
    </div>
  );
}

export function PhotoSheet(props: PhotoActions) {
  return (
    <Sheet
      label="Photo options"
      onClose={props.onClose}
      header={
        <SheetTitle
          title={props.photo.name}
          detail={`${formatSize(props.photo.size)} · ${new Date(props.photo.modified_ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`}
        />
      }
    >
      <SheetItem icon={<PencilSimple size={22} />} onClick={props.onEdit}>
        Edit
      </SheetItem>
      <SheetItem icon={<PencilSimpleLine size={22} />} onClick={props.onRename}>
        Rename
      </SheetItem>
      <div className="mx-6 my-1 h-px bg-separator" />
      <SheetItem icon={<ClipboardText size={22} />} onClick={props.onCopyPath}>
        Copy file path
      </SheetItem>
      <SheetItem icon={<Folder size={22} />} onClick={props.onCopyFolder}>
        Copy folder path
      </SheetItem>
      <div className="mx-6 my-1 h-px bg-separator" />
      <SheetItem icon={<Trash size={22} />} danger onClick={props.onDelete}>
        Delete
      </SheetItem>
    </Sheet>
  );
}

export function RenameDialog(props: {
  name: string;
  touch: boolean;
  onChange: (name: string) => void;
  onCancel: () => void;
  onRename: () => void;
}) {
  return (
    <div className="dialog-wrap centred" onClick={props.onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-title"
        className={`dialog ${props.touch ? "max-w-md px-5 pb-3 pt-6" : "max-w-sm p-5"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="rename-title" className="mb-4 text-[17px] font-semibold">
          Rename photo
        </h2>
        <input
          autoFocus
          value={props.name}
          onChange={(e) => props.onChange(e.target.value)}
          onFocus={(e) => {
            const dot = e.target.value.lastIndexOf(".");
            e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") props.onRename();
            else if (e.key === "Escape") props.onCancel();
            e.stopPropagation();
          }}
          aria-label="File name"
          className={`field-outlined w-full ${props.touch ? "h-14 text-base" : "h-10 text-sm"}`}
        />
        <div className={`flex justify-end gap-2 ${props.touch ? "mt-3" : "mt-4"}`}>
          <button
            onClick={props.onCancel}
            className={props.touch ? "btn-text" : "btn btn-gray"}
          >
            Cancel
          </button>
          <button
            onClick={props.onRename}
            disabled={!props.name.trim()}
            className={props.touch ? "btn-text btn-text-accent" : "btn btn-accent"}
          >
            Rename
          </button>
        </div>
      </div>
    </div>
  );
}

function MenuItem(props: {
  onClick: () => void;
  icon?: React.ReactNode;
  danger?: boolean;
  shortcut?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={props.onClick}
      className={`menu-item ${props.danger ? "!text-danger hover:!bg-danger-soft" : ""}`}
    >
      <span className={props.danger ? "" : "text-muted"}>{props.icon}</span>
      {props.children}
      {props.shortcut && (
        <kbd className="ml-auto pl-4 font-sans text-[11px] text-muted">{props.shortcut}</kbd>
      )}
    </button>
  );
}

function MenuSep() {
  return <div className="mx-2 my-1 h-px bg-separator" />;
}
