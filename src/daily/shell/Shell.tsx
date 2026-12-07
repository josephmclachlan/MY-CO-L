import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "../../settings/AppContext";
import { useSync, useUndo, type LampState } from "../../store/StoreContext";
import {
  SECTIONS,
  pagesOf,
  sectionById,
  type SectionId,
} from "../nav/dailyMap";
import { useNav } from "../nav/route";
import { Icon } from "../ui/icons";
import { Btn, Segmented, secStyle, usePhone, Overlay } from "../ui/kit";
import { useToast } from "../ui/toast";
import { plain } from "../plain";
import { SearchBox, useFind } from "./Search";
import { LogSomething } from "./LogSomething";
import type { Farm } from "../data";

export const LAMP_WORDS: Record<LampState, string> = {
  LOCAL: "Saved on this device.",
  SYNCED: "Saved and synced.",
  WAITING: "Saved on this device. Will sync when online.",
  CONFLICT: "Saved. Two edits clashed: see Edit history.",
  OFFLINE: "Saved on this device. Will sync when online.",
  LOCKED: "Locked. Unlock in the Terminal.",
  "NOT SAVED": "Not saving: this browser blocks storage.",
};
const LAMP_COLOR: Record<LampState, string> = {
  LOCAL: "#14603B",
  SYNCED: "#14603B",
  WAITING: "#7A4300",
  CONFLICT: "#B42318",
  OFFLINE: "#7A4300",
  LOCKED: "#B42318",
  "NOT SAVED": "#B42318",
};

export function Lamp() {
  const { lamp } = useSync();
  return (
    <div className="d-lamp" role="status">
      <i style={{ background: LAMP_COLOR[lamp] }} />
      <span>{LAMP_WORDS[lamp]}</span>
    </div>
  );
}

/** Daily / Terminal: the version switch. */
export function FaceSwitch() {
  const nav = useNav();
  return (
    <Segmented
      label="Version"
      value="DAILY"
      options={[
        { id: "DAILY", label: "Daily" },
        { id: "TERMINAL", label: "Terminal" },
      ]}
      onPick={(v) => v === "TERMINAL" && nav.toTerminal(nav.page)}
      block
    />
  );
}

/** Gloves: the same setting as the Terminal's GLOVE. */
export function GloveSwitch() {
  const { settings, update } = useApp();
  return (
    <Segmented
      label="Gloves"
      value={settings.glove ? "on" : "off"}
      options={[
        { id: "off", label: "Normal" },
        { id: "on", label: "Big buttons" },
      ]}
      onPick={(v) => update((s) => ({ ...s, glove: v === "on" }))}
      block
    />
  );
}

function Rail({ farm }: { farm: Farm }) {
  const nav = useNav();
  const here = nav.section.id;
  const sections = SECTIONS.filter((s) => s.id !== "settings");
  const settings = sectionById("settings");
  const Sub = ({ id }: { id: SectionId }) => {
    const pages = pagesOf(id).filter((p) => p.station !== "today");
    let grp: string | undefined;
    return (
      <div className="d-subnav" style={secStyle(sectionById(id))}>
        {pages.map((p) => {
          const head = p.group && p.group !== grp ? (grp = p.group) : null;
          return (
            <div key={p.station} style={{ display: "contents" }}>
              {head && <span className="grp eyebrow">{head}</span>}
              <button
                type="button"
                className={nav.page === p.station ? "on" : ""}
                aria-current={nav.page === p.station ? "page" : undefined}
                onClick={() => nav.go(p.station)}
              >
                {p.title}
                {p.tier === "B" && (
                  <span className="tier" title="Opens in the Terminal">
                    ↗
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>
    );
  };
  return (
    <nav className="d-rail" aria-label="Sections">
      <div className="d-brand">
        <span className="d-brand-mark">M/C</span>
        <span>
          <b>MY/CO/L</b>
          <span>Black Flag Fungi</span>
        </span>
      </div>
      <div className="d-rail-list">
        {sections.map((s) => {
          const b = farm.badges.get(s.id);
          const on = here === s.id;
          return (
            <div key={s.id} style={{ display: "contents" }}>
              <button
                type="button"
                className={`d-nav${on ? " on" : ""}`}
                aria-current={
                  on && nav.page.startsWith("sec:") ? "page" : undefined
                }
                onClick={() =>
                  nav.go(s.id === "today" ? "today" : `sec:${s.id}`)
                }
              >
                <span className="d-ico-tile" style={{ background: s.color }}>
                  <Icon name={s.icon} size={16} />
                </span>
                <span className="lbl">{s.name}</span>
                {b && b.n > 0 && (
                  <span
                    className={`d-badge${b.alarm ? " alarm" : ""}`}
                    aria-label={`${b.n} waiting`}
                  >
                    {b.n}
                  </span>
                )}
              </button>
              {on && s.id !== "today" && <Sub id={s.id} />}
            </div>
          );
        })}
      </div>
      <div className="d-rail-foot">
        <button
          type="button"
          className={`d-nav${here === "settings" ? " on" : ""}`}
          onClick={() => nav.go("sec:settings")}
        >
          <span className="d-ico-tile" style={{ background: settings.color }}>
            <Icon name="settings" size={16} />
          </span>
          <span className="lbl">Settings</span>
        </button>
        {here === "settings" && <Sub id="settings" />}
        <span className="eyebrow">Version</span>
        <FaceSwitch />
        <Lamp />
      </div>
    </nav>
  );
}

function UndoBtn() {
  const { last, undo } = useUndo();
  const toast = useToast();
  if (!last) return null;
  return (
    <Btn
      kind="quiet"
      sm
      label={`Undo ${plain(last.label)}`}
      onClick={async () => {
        const l = await undo();
        if (l) toast.note(`Undone: ${plain(l)}`);
      }}
    >
      <Icon name="undo" size={18} /> Undo
    </Btn>
  );
}

function Top({ title, onLog }: { title: string; onLog: () => void }) {
  const nav = useNav();
  const s = nav.section;
  return (
    <header className="d-top">
      <div className="title">
        <span className="d-chip" style={{ background: s.tint, color: s.deep }}>
          {s.name}
        </span>
        <h1>{title}</h1>
      </div>
      <UndoBtn />
      <SearchBox />
      <Btn kind="ink" onClick={onLog}>
        <Icon name="plus" size={18} /> Log something
      </Btn>
    </header>
  );
}

const TABS: { id: SectionId; page: string; label: string }[] = [
  { id: "today", page: "today", label: "Today" },
  { id: "grow", page: "sec:grow", label: "Grow" },
  { id: "sell", page: "sec:sell", label: "Sell" },
  { id: "money", page: "sec:money", label: "Money" },
];

function MoreSheet({ farm, onClose }: { farm: Farm; onClose: () => void }) {
  const nav = useNav();
  const [q, setQ] = useState("");
  const found = useFind(q);
  const go = (p: string) => {
    onClose();
    nav.go(p);
  };
  return (
    <Overlay title="All sections" onClose={onClose} full>
      <div className="d-field">
        <input
          className="d-input"
          type="text"
          placeholder="Search or ask"
          aria-label="Search or ask"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {q.trim() ? (
        <div className="d-list" style={{ marginTop: 10 }}>
          {found.map((f) => (
            <button
              key={f.key}
              type="button"
              className="d-row"
              onClick={() =>
                f.ask
                  ? (onClose(), nav.toTerminal("ask"))
                  : f.page && go(f.page)
              }
            >
              <span className="main">
                <b>{f.title}</b>
                <small>{f.sub}</small>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="d-list" style={{ marginTop: 10 }}>
            {SECTIONS.map((s) => {
              const b = farm.badges.get(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  className="d-row"
                  style={{ minHeight: 60 }}
                  onClick={() => go(s.id === "today" ? "today" : `sec:${s.id}`)}
                >
                  <span
                    className="d-ico-tile"
                    style={{
                      background: s.color,
                      width: 36,
                      height: 36,
                      borderRadius: 9,
                      display: "grid",
                      placeItems: "center",
                      color: "#fff",
                      flex: "none",
                    }}
                  >
                    <Icon name={s.icon} size={18} />
                  </span>
                  <span className="main">
                    <b>{s.name}</b>
                    <small>{s.sub}</small>
                  </span>
                  {b && b.n > 0 && (
                    <span className={`d-badge${b.alarm ? " alarm" : ""}`}>
                      {b.n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
            <span className="eyebrow">Version</span>
            <FaceSwitch />
            <Lamp />
          </div>
        </>
      )}
    </Overlay>
  );
}

function PhoneBar({ farm, onLog }: { farm: Farm; onLog: () => void }) {
  const nav = useNav();
  const [more, setMore] = useState(false);
  const here = nav.section.id;
  const inTabs = TABS.some((t) => t.id === here);
  return (
    <>
      <button
        type="button"
        className="d-fab"
        onClick={onLog}
        aria-label="Log something"
      >
        <Icon name="plus" size={22} /> Log
      </button>
      <nav className="d-tabbar" aria-label="Sections">
        {TABS.map((t) => {
          const s = sectionById(t.id);
          const on = here === t.id;
          const b = farm.badges.get(t.id);
          return (
            <button
              key={t.id}
              type="button"
              className={on ? "on" : ""}
              style={{ ["--tab-c" as string]: s.color }}
              aria-current={on ? "page" : undefined}
              onClick={() => nav.go(t.page)}
            >
              <span style={{ position: "relative" }}>
                <Icon name={s.icon} size={22} />
                {b && b.n > 0 && (
                  <i
                    className={`d-badge${b.alarm ? " alarm" : ""}`}
                    style={{
                      position: "absolute",
                      top: -6,
                      right: -14,
                      minWidth: 18,
                      height: 18,
                      fontSize: 11,
                      fontStyle: "normal",
                    }}
                  >
                    {b.n}
                  </i>
                )}
              </span>
              {t.label}
            </button>
          );
        })}
        <button
          type="button"
          className={!inTabs ? "on" : ""}
          style={{ ["--tab-c" as string]: nav.section.color }}
          onClick={() => setMore(true)}
        >
          <Icon name="more" size={22} />
          More
        </button>
      </nav>
      {more && <MoreSheet farm={farm} onClose={() => setMore(false)} />}
    </>
  );
}

export function Shell({
  farm,
  title,
  children,
}: {
  farm: Farm;
  title: string;
  children: ReactNode;
}) {
  const phone = usePhone();
  const nav = useNav();
  const [log, setLog] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (
        t.closest('input, textarea, [role="dialog"]') ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        nav.form
      )
        return;
      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("d-search")?.focus();
      } else if (
        e.key === "l" ||
        e.key === "L" ||
        e.key === "n" ||
        e.key === "N"
      ) {
        e.preventDefault();
        setLog(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [nav.form]);
  return (
    <>
      {!phone && <Rail farm={farm} />}
      <div className="d-main" style={secStyle(nav.section)}>
        {!phone && <Top title={title} onLog={() => setLog(true)} />}
        <main className="d-scroll" id="d-main">
          {children}
        </main>
        {phone && <PhoneBar farm={farm} onLog={() => setLog(true)} />}
      </div>
      {log && <LogSomething onClose={() => setLog(false)} />}
    </>
  );
}
