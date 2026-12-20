export function About() {
  return (
    <main className="screen" id="main">
      <a className="back-link" href="#/">
        ← Favourite stops
      </a>
      <h1 className="screen-title">About</h1>

      <section className="about-section">
        <h2 className="about-heading">Public holidays</h2>
        <p className="about-body">
          Holiday service differs by feed. rapid-bus-mrtfeeder publishes
          calendar_dates.txt exceptions and honours them; rapid-bus-kl
          publishes none, so it shows weekday service on a Malaysian public
          holiday. This comes from the open data and cannot be corrected here.
        </p>
      </section>

      <section className="about-section">
        <h2 className="about-heading">Install on your phone</h2>
        <p className="about-body">
          On iPhone or iPad, open this page in Safari, tap Share, then Add to
          Home Screen. On Android, open the browser menu and choose Install app
          or Add to Home screen.
        </p>
      </section>

      <section className="about-section">
        <h2 className="about-heading">Offline and last known arrivals</h2>
        <p className="about-body">
          Favourite stops and arrivals you have opened are cached for offline use.
          Arrivals older than 10 minutes are shown as last known with their age,
          never as a ticking countdown, so a stale answer is not presented as
          live.
        </p>
      </section>

      <section className="about-section">
        <h2 className="about-heading">Data</h2>
        <p className="about-body">
          Arrival data comes from data.gov.my open GTFS feeds under CC BY 4.0.
        </p>
      </section>
    </main>
  );
}
