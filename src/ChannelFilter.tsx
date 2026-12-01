// The channel filter, drawn like the host's compact selects (a quiet button
// with a caret that opens a menu of choices) rather than the browser's own
// <select>, which plugins would otherwise be left with.
import { React } from "./react.ts";
import { CaretDownIcon } from "./ui.tsx";

export type Choice = Readonly<{ value: string; label: string }>;

export function ChannelFilter({
  value,
  choices,
  onChange,
}: {
  value: string;
  choices: readonly Choice[];
  onChange(value: string): void;
}) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const button = React.useRef<HTMLButtonElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const listId = React.useId();
  const current = choices.find((c) => c.value === value) ?? choices[0];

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

  const choose = (choice: Choice | undefined) => {
    setOpen(false);
    button.current?.focus();
    if (choice) onChange(choice.value);
  };
  // The highlighted choice stays in view as the keyboard moves it.
  React.useEffect(() => {
    if (!open) return;
    list.current
      ?.querySelector(`[id="${listId}-${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);
  const show = () => {
    setActive(Math.max(0, choices.findIndex((c) => c.value === value)));
    setOpen(true);
  };

  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <button
        ref={button}
        type="button"
        className="text-body-sm"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Channel: ${current?.label ?? ""}`}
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
          height: "1.75rem",
          padding: "0 var(--space-2)",
          border: "1px solid var(--border-color-standard, rgba(127,127,127,.3))",
          borderRadius: "var(--radius-control, 6px)",
          background: "transparent",
          color: "inherit",
          cursor: "pointer",
          maxWidth: "16rem",
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {current?.label}
        </span>
        <CaretDownIcon size={14} />
      </button>
      {open && (
        <div
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-label="Channel"
          aria-activedescendant={`${listId}-${active}`}
          onKeyDown={(event) => {
            if (event.key === "Escape" || event.key === "Tab") {
              event.preventDefault();
              choose(undefined);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((i) => Math.min(choices.length - 1, i + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (event.key === "Home") {
              event.preventDefault();
              setActive(0);
            } else if (event.key === "End") {
              event.preventDefault();
              setActive(choices.length - 1);
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              choose(choices[active]);
            }
          }}
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            insetInlineStart: 0,
            zIndex: 20,
            minWidth: "12rem",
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
          {choices.map((choice, index) => (
            <div
              key={choice.value || "all"}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={choice.value === value}
              className="text-body-sm"
              onPointerMove={() => setActive(index)}
              onClick={() => choose(choice)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--space-2)",
                padding: "var(--space-1) var(--space-2)",
                borderRadius: "var(--radius-row, 6px)",
                cursor: "pointer",
                background: index === active ? "var(--surface-navigation-selected, rgba(127,127,127,.15))" : "transparent",
                fontWeight: choice.value === value ? "var(--type-weight-semibold, 600)" : undefined,
              }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {choice.label}
              </span>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}
