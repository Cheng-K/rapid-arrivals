import { formatHeaderDate } from "../format.ts";

export function Header() {
  return (
    <header className="site-header">
      <a className="brand" href="#/">
        my public tracker
      </a>
      <div className="header-end">
        <span className="header-date">{formatHeaderDate(new Date())}</span>
        <a className="header-search" href="#/search">
          Search
        </a>
      </div>
    </header>
  );
}
