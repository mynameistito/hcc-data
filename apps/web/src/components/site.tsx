import { useRouterState } from "@tanstack/react-router";
import { Menu, Moon, Search, Sun, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";

import type { Entry } from "../model.ts";
import { pageName, pages } from "../topics.ts";

const topicNav = [
  { path: "parking", name: "Parking" },
  { path: "traffic", name: "Traffic" },
  { path: "pedestrians", name: "Walking" },
  { path: "cycling", name: "Cycling" },
  { path: "animals", name: "Dogs" },
  { path: "food-safety", name: "Food safety" },
  { path: "parks", name: "Parks" },
  { path: "playgrounds", name: "Playgrounds" },
  { path: "suburbs", name: "Suburbs" },
  { path: "waste", name: "Bins" },
  { path: "council", name: "Council" },
];

const toolNav = [
  { path: "explore", name: "Data explorer" },
  { path: "map", name: "City map" },
  { path: "compare", name: "Compare" },
  { path: "downloads", name: "Downloads" },
  { path: "developers", name: "Developers" },
];

const NavLinks = ({
  className,
  links,
  path,
  onNavigate,
}: {
  className: string;
  links: typeof topicNav;
  path: string;
  onNavigate: () => void;
}) => (
  <ul className={className}>
    {links.map(({ path: key, name }) => {
      const url = `/${key}`;
      const active = path === url || path.startsWith(`${url}/`);

      return (
        <li key={key}>
          <a
            href={url}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
          >
            {name}
          </a>
        </li>
      );
    })}
  </ul>
);

const themeEvent = "hcc-data-theme";

const subscribeTheme = (notify: () => void) => {
  window.addEventListener("storage", notify);
  window.addEventListener(themeEvent, notify);

  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(themeEvent, notify);
  };
};

const themeModes = ["system", "light", "dark"] as const;

type Theme = (typeof themeModes)[number];

const onlineSubscribe = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);

  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

const themeValue = (): Theme => {
  let value: string | null | undefined;

  try {
    value = localStorage.getItem(themeEvent);
  } catch {
    value = document.documentElement.dataset.theme;
  }

  return value === "light" || value === "dark" ? value : "system";
};

const toggleTheme = () => {
  const current = themeValue();

  const next =
    themeModes[(themeModes.indexOf(current) + 1) % themeModes.length] ??
    "system";

  document.documentElement.dataset.theme = next;

  try {
    localStorage.setItem(themeEvent, next);
  } catch {
    // The document theme still works when browser storage is unavailable.
  }

  window.dispatchEvent(new Event(themeEvent));
};

export const Site = ({
  children,
  entries,
}: {
  children: ReactNode;
  entries: Entry[];
}) => {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [menu, setMenu] = useState(false);
  const [term, setTerm] = useState("");

  const theme = useSyncExternalStore(
    subscribeTheme,
    themeValue,
    () => "system"
  );

  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const online = useSyncExternalStore(
    onlineSubscribe,
    () => navigator.onLine,
    () => true
  );

  const query = term.trim().toLowerCase();

  const matches = [
    { href: "/", label: "Overview", context: "Page" },
    ...Object.entries(pages).map(([key, title]) => ({
      href: `/${key}`,
      label: title,
      context: "Page",
    })),
    ...entries.map(({ dataset }) => ({
      href: `/datasets/${dataset.id}`,
      label: dataset.name,
      context: dataset.publisher,
    })),
  ]
    .filter((result) =>
      `${result.label} ${result.href}`.toLowerCase().includes(query)
    )
    .slice(0, 12);

  const closeMenu = () => {
    setMenu(false);
  };

  const openSearch = useCallback(() => {
    dialog.current?.showModal();
    input.current?.focus();
  }, []);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
    };

    window.addEventListener("keydown", keyboard);

    return () => {
      window.removeEventListener("keydown", keyboard);
    };
  }, [openSearch]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <div className="app-shell">
      <a className="skip" href="#content" tabIndex={0}>
        Skip to content
      </a>
      <header className="masthead">
        <a className="brand" href="/">
          <img src="/favicon.svg" alt="" width="36" height="36" />
          HCC-Data
        </a>
        <div className="top-actions">
          <button className="search-button" type="button" onClick={openSearch}>
            <Search aria-hidden="true" size={18} />
            <span className="search-button-label">Search</span>
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={toggleTheme}
            aria-label={`Theme: ${theme}. Change theme`}
          >
            {theme === "dark" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
        </div>
        <button
          aria-label={menu ? "Close menu" : "Open menu"}
          aria-controls="site-nav"
          aria-expanded={menu}
          className="mobile-menu icon-button"
          onClick={() => {
            setMenu(!menu);
          }}
          type="button"
        >
          {menu ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav
          aria-label="Main navigation"
          className={menu ? "site-nav open" : "site-nav"}
          id="site-nav"
        >
          <NavLinks
            className="nav-tools"
            links={toolNav}
            onNavigate={closeMenu}
            path={path}
          />
          <NavLinks
            className="nav-topics"
            links={topicNav}
            onNavigate={closeMenu}
            path={path}
          />
        </nav>
      </header>
      <main id="content" tabIndex={-1} className="content">
        {!online && (
          <output className="offline">
            You are offline. Previously loaded data may still be available.
          </output>
        )}
        <Breadcrumbs path={path} entries={entries} />
        {children}
      </main>
      <footer className="site-foot">
        <p>
          HCC-Data is an independent community project about Kirikiriroa
          Hamilton. Hamilton City Council does not run or endorse it.
        </p>
        <div>
          <a href="/about">About</a>
          <a href="/status">Source status</a>
          <a href="/methodology">Methodology</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/accessibility">Accessibility</a>
        </div>
      </footer>
      <dialog
        ref={dialog}
        className="command"
        aria-label="Search HCC-Data"
        onClose={() => {
          setTerm("");
        }}
      >
        <div className="command-input">
          <Search size={19} />
          <input
            ref={input}
            value={term}
            onChange={(event) => {
              setTerm(event.target.value);
            }}
            placeholder="Find a page or dataset"
            aria-label="Search pages and datasets"
          />
          <button
            className="icon-button"
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close search"
          >
            <X size={17} />
          </button>
        </div>
        <div className="command-results">
          {matches.map((match) => (
            <a key={match.href} href={match.href} tabIndex={0}>
              {match.label}
              <small>{match.context}</small>
            </a>
          ))}
          {matches.length === 0 && <p>No pages or datasets match.</p>}
        </div>
      </dialog>
    </div>
  );
};

const Breadcrumbs = ({ path, entries }: { path: string; entries: Entry[] }) => {
  const parts = path.split("/").filter(Boolean);

  if (parts.length < 2) {
    return null;
  }

  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      {parts.map((part, index) => {
        const key = parts.slice(0, index + 1).join("/");

        const title =
          pageName(key) ??
          entries.find(({ dataset }) => dataset.id === part)?.dataset.name ??
          part.replaceAll("-", " ");

        return index === parts.length - 1 ? (
          <span aria-current="page" key={key}>
            {title}
          </span>
        ) : (
          <span key={key}>
            <a href={`/${key}`}>{title}</a> /
          </span>
        );
      })}
    </nav>
  );
};
