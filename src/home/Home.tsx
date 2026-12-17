import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Star,
  Trash,
  X,
} from "@phosphor-icons/react";
import { About } from "../about/About";
import { basename, deleteTrashItem, emptyTrash, listImages, listTrash, restoreTrash, type ImageFile, type TrashEntry } from "../platform/api";
import { SheetTitle, SORT_OPTIONS, TopButton } from "../ui/controls";
import { askConfirm, showError } from "../ui/dialogs";
import { Dropdown } from "../ui/Dropdown";
import {
  COVER_PX,
  DirCard,
  EmptyHint,
  EmptyNote,
  NavTab,
  PhotoGrid,
  Pill,
  SkeletonGrid,
  TrashGrid,
  useCellPx,
  type OpenAction,
} from "./homeParts";
import { Sheet, SheetItem } from "../ui/Sheet";
import { sortFiles, type SortKey } from "../sort";
import { THEME_ICONS, type Theme } from "../ui/theme";
import type { useUpdater } from "../about/updater";

type HomeTab = "folders" | "photos" | "favourites" | "trash";
const HOME_TAB_DEFAULT: HomeTab = "folders";

// Called by App, not by Home: the tab, the lists and the scroll positions have to outlive Home,
// which is unmounted while a photo is open.
export function useHome(visible: boolean, recentDirs: string[]) {
  const [homeTab, setHomeTab] = useState<HomeTab>("folders");
  const [photos, setPhotos] = useState<ImageFile[] | null>(null);
  const [trashItems, setTrashItems] = useState<TrashEntry[] | null>(null);
  const [homeSheet, setHomeSheet] = useState<{ dir: string } | { trash: TrashEntry } | null>(null);
  const [about, setAbout] = useState(false);
  const [emptyDirs, setEmptyDirs] = useState<ReadonlySet<string>>(() => new Set());
  const markEmpty = useCallback(
    (d: string, empty: boolean) =>
      setEmptyDirs((prev) => {
        if (prev.has(d) === empty) return prev;
        const next = new Set(prev);
        if (empty) next.add(d);
        else next.delete(d);
        return next;
      }),
    []
  );
  const homeScrollRef = useRef<HTMLDivElement>(null);
  const homePlaces = useRef<Partial<Record<HomeTab, number>>>({});
  const [coverGridRef, coverPx] = useCellPx(COVER_PX);

  const doRestore = useCallback(async (id: string) => {
    try {
      await restoreTrash(id);
      setTrashItems((prev) => prev?.filter((t) => t.id !== id) ?? prev);
    } catch (err) {
      showError("Couldn't restore the photo", err);
    }
  }, []);

  const doDeletePermanent = useCallback(async (entry: TrashEntry) => {
    const ok = await askConfirm({
      title: `Delete "${entry.name}"?`,
      body: "This deletes the photo for good. It can't be undone.",
      action: "Delete",
      danger: true,
    });
    if (!ok) return;
    await deleteTrashItem(entry.id);
    setTrashItems((prev) => prev?.filter((t) => t.id !== entry.id) ?? prev);
  }, []);

  const doEmptyTrash = useCallback(async () => {
    const ok = await askConfirm({
      title: "Empty Trash?",
      body: "This deletes everything in Trash for good. It can't be undone.",
      action: "Empty Trash",
      danger: true,
    });
    if (!ok) return;
    await emptyTrash();
    setTrashItems([]);
  }, []);

  useEffect(() => {
    if (!visible || homeTab !== "photos") return;
    let live = true;
    Promise.all(recentDirs.map((d) => listImages(d).catch(() => [] as ImageFile[]))).then(
      (lists) => {
        if (!live) return;
        const seen = new Set<string>();
        const uniq = lists.flat().filter((f) => (seen.has(f.path) ? false : seen.add(f.path)));
        setPhotos(uniq);
      }
    );
    return () => {
      live = false;
    };
  }, [visible, homeTab, recentDirs]);

  useEffect(() => {
    if (!visible || homeTab !== "trash") return;
    let live = true;
    listTrash()
      .then((t) => live && setTrashItems(t))
      .catch(() => live && setTrashItems([]));
    return () => {
      live = false;
    };
  }, [visible, homeTab]);

  useLayoutEffect(() => {
    const el = homeScrollRef.current;
    if (el) el.scrollTop = homePlaces.current[homeTab] ?? 0;
  }, [visible, homeTab, photos, trashItems]);

  // The two halves of Android's back ladder that belong to Home. Each answers whether it did
  // anything.
  const closeOverlay = () => {
    if (homeSheet) setHomeSheet(null);
    else if (about) setAbout(false);
    else return false;
    return true;
  };
  const leaveTab = () => {
    if (homeTab === HOME_TAB_DEFAULT) return false;
    setHomeTab(HOME_TAB_DEFAULT);
    return true;
  };

  return {
    homeTab, setHomeTab, photos, trashItems, homeSheet, setHomeSheet, about, setAbout,
    emptyDirs, markEmpty, homeScrollRef, homePlaces, coverGridRef, coverPx,
    doRestore, doDeletePermanent, doEmptyTrash, closeOverlay, leaveTab,
  };
}

export function Home(props: {
  home: ReturnType<typeof useHome>;
  updater: ReturnType<typeof useUpdater>;
  touch: boolean;
  version: string;
  theme: Theme;
  onCycleTheme: () => void;
  sort: SortKey;
  onSort: (sort: SortKey) => void;
  recentDirs: string[];
  favorites: string[];
  openAction: OpenAction;
  onOpenDir: (dir: string) => void;
  onRemoveDir: (dir: string) => void;
  onOpenPhoto: (path: string) => void;
  toast: React.ReactNode;
}) {
  const { updater, touch: isAndroid, version: appVersion, sort, recentDirs, favorites, openAction } = props;
  const {
    homeTab, setHomeTab, photos, trashItems, homeSheet, setHomeSheet, about, setAbout,
    emptyDirs, markEmpty, homeScrollRef, homePlaces, coverGridRef, coverPx,
    doRestore, doDeletePermanent, doEmptyTrash,
  } = props.home;
  const ThemeIcon = THEME_ICONS[props.theme];
  const showSort = homeTab === "folders" || homeTab === "photos";
  const label =
    homeTab === "favourites"
      ? "Favourites"
      : homeTab === "photos"
      ? "Photos"
      : homeTab === "trash"
      ? "Trash"
      : "Recent";
  const favItems = favorites.map((p) => ({ path: p, name: basename(p) }));

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-3 py-2">
        <div className="flex items-baseline gap-2 pl-1">
          {isAndroid && <span className="text-[17px] font-semibold">Gallery</span>}
          <span className="text-xs tabular-nums text-muted">{appVersion && `v${appVersion}`}</span>
        </div>
        <div className="flex items-center gap-1">
          <TopButton
            title={updater.update ? "About Gallery: update available" : "About Gallery"}
            badge={!!updater.update}
            onClick={() => setAbout(true)}
          >
            <Info size={isAndroid ? 22 : 17} />
          </TopButton>
          <TopButton title={`Theme: ${props.theme}`} onClick={props.onCycleTheme}>
            <ThemeIcon size={isAndroid ? 22 : 17} />
          </TopButton>
          <TopButton title={openAction.title} onClick={openAction.onClick}>
            <openAction.Icon size={isAndroid ? 22 : 17} />
          </TopButton>
        </div>
      </div>

      <div
        ref={homeScrollRef}
        onScroll={(e) => {
          homePlaces.current[homeTab] = e.currentTarget.scrollTop;
        }}
        className="flex-1 overflow-y-auto overflow-x-hidden px-4"
      >
        <div className="grid grid-cols-2 gap-3 pt-1">
          <Pill
            active={homeTab === "favourites"}
            icon={<Star size={18} weight={homeTab === "favourites" ? "fill" : "regular"} />}
            label="Favourites"
            onClick={() => setHomeTab("favourites")}
          />
          <Pill
            active={homeTab === "trash"}
            icon={<Trash size={18} />}
            label="Trash"
            onClick={() => setHomeTab("trash")}
          />
        </div>

        <div
          className={`flex justify-between gap-3 ${
            isAndroid ? "min-h-[76px] items-center pb-2 pt-4" : "items-center py-3"
          }`}
        >
          <h1 className={isAndroid ? "large-title" : "text-lg font-semibold"}>{label}</h1>
          {showSort && (
            <Dropdown value={sort} options={SORT_OPTIONS} onChange={props.onSort} title="Sort order" />
          )}
          {homeTab === "trash" && trashItems && trashItems.length > 0 && (
            <button
              onClick={doEmptyTrash}
              className="btn btn-danger h-8 px-3 text-xs"
            >
              Empty trash
            </button>
          )}
        </div>

        {homeTab === "folders" && recentDirs.every((d) => emptyDirs.has(d)) && (
          <EmptyHint action={openAction} label="No folders yet" />
        )}
        {homeTab === "folders" && (
            <div
              ref={coverGridRef}
              className="grid grid-cols-2 gap-x-3 gap-y-5 pb-8 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
            >
              {recentDirs.map((d) => (
                <DirCard
                  key={d}
                  dir={d}
                  sort={sort}
                  coverPx={coverPx}
                  onEmpty={markEmpty}
                  onOpen={() => props.onOpenDir(d)}
                  onRemove={() => props.onRemoveDir(d)}
                  onHold={isAndroid ? () => setHomeSheet({ dir: d }) : undefined}
                />
              ))}
            </div>
        )}

        {homeTab === "photos" &&
          (photos === null ? (
            <SkeletonGrid touch={isAndroid} />
          ) : photos.length ? (
            <PhotoGrid items={sortFiles(photos, sort)} touch={isAndroid} onOpen={props.onOpenPhoto} />
          ) : (
            <EmptyHint action={openAction} label="No photos yet" />
          ))}

        {homeTab === "favourites" &&
          (favItems.length ? (
            <PhotoGrid items={favItems} touch={isAndroid} onOpen={props.onOpenPhoto} />
          ) : (
            <EmptyNote icon={Star}>
              No favourites yet. {isAndroid ? "Tap" : "Click"} the heart on a photo to keep it here.
            </EmptyNote>
          ))}

        {homeTab === "trash" &&
          (trashItems === null ? (
            <SkeletonGrid touch={isAndroid} />
          ) : trashItems.length ? (
            <TrashGrid
              items={trashItems}
              touch={isAndroid}
              onPick={(trash) => setHomeSheet({ trash })}
              onRestore={doRestore}
              onDelete={doDeletePermanent}
            />
          ) : (
            <EmptyNote icon={Trash}>Trash is empty.</EmptyNote>
          ))}
      </div>

      <div className="bar flex border-t">
        <NavTab
          active={homeTab === "photos"}
          icon={<ImageIcon size={20} />}
          label="Photos"
          onClick={() => setHomeTab("photos")}
        />
        <NavTab
          active={homeTab === "folders"}
          icon={<Folder size={20} />}
          label="Folders"
          onClick={() => setHomeTab("folders")}
        />
      </div>

      {about && (
        <About
          version={appVersion}
          touch={isAndroid}
          updater={updater}
          onClose={() => setAbout(false)}
        />
      )}
      {homeSheet && "trash" in homeSheet && (
        <Sheet
          label="Trash options"
          onClose={() => setHomeSheet(null)}
          header={
            <SheetTitle
              title={homeSheet.trash.name}
              detail={`Deleted ${new Date(homeSheet.trash.deleted_ms).toLocaleDateString([], { dateStyle: "medium" })}`}
            />
          }
        >
          <SheetItem
            icon={<ArrowCounterClockwise size={22} />}
            onClick={() => doRestore(homeSheet.trash.id)}
          >
            Restore
          </SheetItem>
          <SheetItem icon={<Trash size={22} />} danger onClick={() => doDeletePermanent(homeSheet.trash)}>
            Delete permanently
          </SheetItem>
        </Sheet>
      )}
      {homeSheet && "dir" in homeSheet && (
        <Sheet
          label="Folder options"
          onClose={() => setHomeSheet(null)}
          header={<SheetTitle title={basename(homeSheet.dir)} detail={homeSheet.dir} />}
        >
          <SheetItem icon={<FolderOpen size={22} />} onClick={() => props.onOpenDir(homeSheet.dir)}>
            Open
          </SheetItem>
          <SheetItem icon={<X size={22} />} onClick={() => props.onRemoveDir(homeSheet.dir)}>
            Remove from Home
          </SheetItem>
        </Sheet>
      )}
      {props.toast}
    </div>
  );
}
