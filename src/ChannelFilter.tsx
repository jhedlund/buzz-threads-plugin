// The channel filter: a quiet button that opens a menu of channels to narrow
// the list to. Several can be chosen at once (an empty choice means every
// channel); when any are chosen the button turns accent and carries an (x) to
// clear. Drawn like the host's compact selects rather than the browser's own
// <select>, which plugins would otherwise be left with.
import { React } from "./react.ts";
import { CaretDownIcon, CheckIcon, FilterIcon, XIcon } from "./ui.tsx";

export type Choice = Readonly<{ value: string; label: string }>;

/** The "every channel" row, always first in the menu. */
const ALL = "";

export function ChannelFilter({
  value,
  choices,
  onChange,
}: {
  value: readonly string[];
  choices: readonly Choice[];
  onChange(value: readonly string[]): void;
}) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const button = React.useRef<HTMLButtonElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const listId = React.useId();
  const selected = React.useMemo(() => new Set(value), [value]);
  const filtering = value.length > 0;
  const options = React.useMemo<readonly Choice[]>(
    () => [{ value: ALL, label: "All channels" }, ...choices],
    [choices],
  );
  const chosen = (option: Choice) =>
    option.value === ALL ? value.length === 0 : selected.has(option.value);

  // What the button reads: every channel, the one chosen channel by name, or a
  // count once more than one is chosen.
  const label =
    value.length === 0
      ? "All channels"
      : value.length === 1
        ? (choices.find((c) => c.value === value[0])?.label ?? "1 channel")
        : `${value.length} channels`;

  React.useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    list.current?.focus();
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  // The highlighted choice stays in view as the keyboard moves it.
  React.useEffect(() => {
    if (!open) return;
    list.current
      ?.querySelector(`[id="${listId}-${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  const clear = () => onChange([]);
  // Toggle one option without closing, so several can be chosen in a row.
  // "All channels" clears the filter.
  const toggle = (option: Choice) => {
    if (option.value === ALL) {
      clear();
      return;
    }
    onChange(
      selected.has(option.value)
        ? value.filter((v) => v !== option.value)
        : [...value, option.value],
    );
  };

  const show = () => {
    const first = options.findIndex(chosen);
    setActive(Math.max(0, first));
    setOpen(true);
  };

  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          height: "1.75rem",
          borderRadius: "var(--radius-control, 6px)",
          border: `1px solid ${filtering ? "var(--affordance-prominent-mark, #4a8cff)" : "var(--border-color-standard, rgba(127,127,127,.3))"}`,
          background: filtering ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
          color: filtering ? "var(--affordance-prominent-mark, #4a8cff)" : "inherit",
          maxWidth: "16rem",
        }}
      >
        <button
          ref={button}
          type="button"
          className="text-body-sm"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={filtering ? `Channel filter: ${label}` : "Filter by channel"}
          onClick={() => (open ? setOpen(false) : show())}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              show();
            }
          }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "var(--space-1)",
            height: "100%",
            padding: "0 var(--space-2)",
            border: "none",
            borderRadius: "inherit",
            background: "transparent",
            color: "inherit",
            cursor: "pointer",
            minWidth: 0,
          }}
        >
          {filtering && <FilterIcon size={14} />}
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {label}
          </span>
          <CaretDownIcon size={14} />
        </button>
        {filtering && (
          <button
            type="button"
            aria-label="Clear channel filter"
            title="Clear filter"
            onClick={(event) => {
              event.stopPropagation();
              clear();
              button.current?.focus();
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              height: "100%",
              padding: "0 var(--space-1)",
              border: "none",
              borderInlineStart: "1px solid var(--affordance-prominent-mark, #4a8cff)",
              borderRadius: 0,
              background: "transparent",
              color: "inherit",
              cursor: "pointer",
            }}
          >
            <XIcon size={14} />
          </button>
        )}
      </span>
      {open && (
        <div
          ref={list}
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          tabIndex={-1}
          aria-label="Filter by channel"
          aria-activedescendant={`${listId}-${active}`}
          onKeyDown={(event) => {
            if (event.key === "Escape" || event.key === "Tab") {
              event.preventDefault();
              setOpen(false);
              button.current?.focus();
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((i) => Math.min(options.length - 1, i + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (event.key === "Home") {
              event.preventDefault();
              setActive(0);
            } else if (event.key === "End") {
              event.preventDefault();
              setActive(options.length - 1);
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              const option = options[active];
              if (option) toggle(option);
            }
          }}
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            insetInlineStart: 0,
            zIndex: 20,
            minWidth: "14rem",
            maxWidth: "20rem",
            maxHeight: "18rem",
            overflowY: "auto",
            padding: "var(--space-1)",
            borderRadius: "var(--radius-panel, 10px)",
            background: "var(--surface-popover, Canvas)",
            boxShadow: "var(--shadow-panel, 0 8px 24px rgba(0,0,0,.25))",
            outline: "none",
          }}
        >
          {options.map((option, index) => {
            const isChosen = chosen(option);
            return (
              <div
                key={option.value || "all"}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={isChosen}
                className="text-body-sm"
                onPointerMove={() => setActive(index)}
                onClick={() => toggle(option)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  padding: "var(--space-1) var(--space-2)",
                  borderRadius: "var(--radius-row, 6px)",
                  cursor: "pointer",
                  background: index === active ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
                  fontWeight: isChosen ? "var(--type-weight-semibold, 600)" : undefined,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: "inline-flex",
                    flex: "none",
                    width: "1rem",
                    color: "var(--affordance-prominent-mark, #4a8cff)",
                    visibility: isChosen ? "visible" : "hidden",
                  }}
                >
                  <CheckIcon size={16} />
                </span>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {option.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </span>
  );
}
