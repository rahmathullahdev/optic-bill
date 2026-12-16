"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { ChevronsUpDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebounce } from "@/hooks/use-debounce";

export interface SearchPickerGroup<T> {
  heading?: string;
  items: T[];
}

export interface SearchPickerKeyContext<T> {
  search: string;
  items: T[];
  close: () => void;
  select: (item: T) => void;
}

export interface SearchPickerProps<T> {
  /** DOM id of the trigger button (used by keyboard shortcuts / tests). */
  id?: string;
  /** Key of the currently selected item, if any. */
  value?: string;
  /** What the trigger shows when an item is selected. */
  selectedLabel?: ReactNode;
  /** What the trigger shows when nothing is selected. */
  placeholder: ReactNode;
  /** Icon shown before the trigger text. */
  icon?: ReactNode;
  searchPlaceholder?: string;
  emptyText?: ReactNode;
  /** Loads matching items for a search term. Called on open and whenever the (debounced) term changes. */
  load: (search: string) => Promise<T[]>;
  getKey: (item: T) => string;
  renderItem: (item: T, selected: boolean) => ReactNode;
  isItemDisabled?: (item: T) => boolean;
  onSelect: (item: T) => void;
  /** Optional grouping of the loaded items (e.g. "Recently added" / "Existing"). */
  group?: (items: T[]) => SearchPickerGroup<T>[];
  /** Fixed entries rendered above the loaded items (e.g. "Walk-in customer"). */
  leading?: ReactNode;
  /** Rendered below the list, e.g. a "Create new" button. Receives `close`. */
  footer?: (close: () => void) => ReactNode;
  /** Enter / shortcut handling on the search input. */
  onInputKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>, ctx: SearchPickerKeyContext<T>) => void;
  /** Items to show in front of the loaded list (e.g. just created ones). */
  extraItems?: T[];
  /** Bumping this number forces a reload of the current search. */
  reloadKey?: number;
  disabled?: boolean;
  error?: boolean;
  className?: string;
  contentClassName?: string;
  /** Called with the search term whenever it changes. */
  onSearchChange?: (search: string) => void;
}

/**
 * One searchable combobox for products, customers and suppliers.
 *
 * Loads items server-side via `load(search)` (debounced), renders them through
 * `renderItem`, and leaves selection semantics to the caller. Keyboard
 * handling on the input (barcode / shortcut Enter) is exposed via
 * `onInputKeyDown` so each picker keeps its own behaviour.
 */
export function SearchPicker<T>({
  id,
  value,
  selectedLabel,
  placeholder,
  icon,
  searchPlaceholder = "Search...",
  emptyText = "No results found.",
  load,
  getKey,
  renderItem,
  isItemDisabled,
  onSelect,
  group,
  leading,
  footer,
  onInputKeyDown,
  extraItems,
  reloadKey = 0,
  disabled,
  error,
  className,
  contentClassName,
  onSearchChange,
}: SearchPickerProps<T>) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [items, setItems] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setIsLoading(true);
      loadRef
        .current(debouncedSearch)
        .then((data) => {
          if (active) setItems(data);
        })
        .catch((err) => console.error("SearchPicker load failed", err))
        .finally(() => {
          if (active) setIsLoading(false);
        });
    });
    return () => {
      active = false;
    };
  }, [open, debouncedSearch, reloadKey]);

  const close = () => {
    setOpen(false);
    setSearch("");
  };

  const select = (item: T) => {
    onSelect(item);
    close();
  };

  const handleSearch = (term: string) => {
    setSearch(term);
    onSearchChange?.(term);
  };

  const extraKeys = new Set((extraItems || []).map(getKey));
  const merged = [...(extraItems || []), ...items.filter((i) => !extraKeys.has(getKey(i)))];
  const groups: SearchPickerGroup<T>[] = group ? group(merged) : [{ items: merged }];
  const hasItems = merged.length > 0;

  const renderEntry = (item: T) => {
    const key = getKey(item);
    const itemDisabled = isItemDisabled?.(item) ?? false;
    return (
      <CommandItem
        key={key}
        value={key}
        disabled={itemDisabled}
        onSelect={() => !itemDisabled && select(item)}
        className={cn("cursor-pointer", itemDisabled && "opacity-50 cursor-not-allowed")}
      >
        {renderItem(item, value === key)}
      </CommandItem>
    );
  };

  return (
    <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "w-full justify-between font-normal",
            !value && "text-muted-foreground",
            error && "border-destructive focus-visible:ring-destructive",
            className
          )}
        >
          <div className="flex items-center gap-2 truncate">
            {icon}
            {value && selectedLabel ? <span className="truncate text-foreground">{selectedLabel}</span> : placeholder}
          </div>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className={cn("w-[300px] sm:w-[480px] p-0", contentClassName)} align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={searchPlaceholder}
            value={search}
            onValueChange={handleSearch}
            onKeyDown={(e) => onInputKeyDown?.(e, { search, items: merged, close, select })}
          />
          <CommandList>
            {leading}
            {isLoading && !hasItems ? (
              <div className="flex items-center justify-center p-4">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground mr-2" />
                <span className="text-sm text-muted-foreground">Searching...</span>
              </div>
            ) : (
              <CommandEmpty>{emptyText}</CommandEmpty>
            )}
            {groups.map((g, idx) =>
              g.items.length === 0 ? null : (
                <CommandGroup key={g.heading || idx} heading={g.heading}>
                  {g.items.map(renderEntry)}
                </CommandGroup>
              )
            )}
          </CommandList>
          {footer && <div className="p-2 border-t border-border">{footer(close)}</div>}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
