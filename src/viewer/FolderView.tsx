import {
  ArrowLeft,
  ArrowsDownUp,
  FilmStrip,
  FolderOpen,
} from "@phosphor-icons/react";
import { basename, formatSize, type ImageFile } from "../platform/api";
import { requestBack } from "../platform/back";
import { SORT_OPTIONS, TopButton } from "../ui/controls";
import { Dropdown } from "../ui/Dropdown";
import { FolderGrid } from "./FolderGrid";
import type { SortKey } from "../sort";
import { THEME_ICONS, type Theme } from "../ui/theme";

export function FolderView(props: {
  files: ImageFile[];
  index: number;
  dir: string;
  touch: boolean;
  keys: boolean;
  place: { current: { dir: string; top: number } };
  theme: Theme;
  onCycleTheme: () => void;
  sort: SortKey;
  onSort: (sort: SortKey) => void;
  onFilmstrip: () => void;
  onOpenPicker: () => void;
  onSelect: (index: number) => void;
  onOpen: (index: number) => void;
  onMenu: (index: number, x: number, y: number) => void;
  children: React.ReactNode;
}) {
  const { files, touch: isAndroid } = props;
  const ThemeIcon = THEME_ICONS[props.theme];
  return (
    <div className="flex h-full flex-col">
      <div
        className={
          isAndroid
            ? "flex shrink-0 items-center px-1.5 py-1"
            : "bar flex items-center gap-1 border-b px-2 py-1.5 text-sm"
        }
      >
        <TopButton title="Back (Backspace)" onClick={requestBack}>
          <ArrowLeft size={isAndroid ? 22 : 17} />
        </TopButton>
        <div className={isAndroid ? "min-w-0 flex-1 px-2" : "ml-1 flex min-w-0 items-baseline gap-2"}>
          <h1 className={`truncate font-semibold ${isAndroid ? "text-[17px] leading-tight" : ""}`}>
            {basename(props.dir)}
          </h1>
          <div className="shrink-0 text-xs tabular-nums text-muted">
            {files.length.toLocaleString()} items · {formatSize(files.reduce((a, f) => a + f.size, 0))}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Dropdown
            value={props.sort}
            options={SORT_OPTIONS}
            onChange={props.onSort}
            title="Sort"
            icon={<ArrowsDownUp size={isAndroid ? 22 : 17} />}
          />
          <TopButton title="Filmstrip view (G)" onClick={props.onFilmstrip}>
            <FilmStrip size={isAndroid ? 22 : 17} />
          </TopButton>
          {!isAndroid && (
            <>
              <TopButton title={`Theme: ${props.theme}`} onClick={props.onCycleTheme}>
                <ThemeIcon size={17} />
              </TopButton>
              <TopButton title="Open (O)" onClick={props.onOpenPicker}>
                <FolderOpen size={17} />
              </TopButton>
            </>
          )}
        </div>
      </div>
      <FolderGrid
        files={files}
        index={props.index}
        touch={isAndroid}
        dir={props.dir}
        place={props.place}
        keys={props.keys}
        onMenu={props.onMenu}
        onSelect={props.onSelect}
        onOpen={props.onOpen}
      />
      {props.children}
    </div>
  );
}
