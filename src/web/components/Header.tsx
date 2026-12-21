import { formatHeaderDate } from "../format.ts";

export function Header() {
  return (
    <header className="site-header">
      <a className="brand" href="#/">
        Rapid Arrivals
      </a>
      <div className="header-end">
        <a className="header-link" href="#/lines">
          Lines
        </a>
        <span className="header-date">{formatHeaderDate(new Date())}</span>
      </div>
    </header>
  );
}
