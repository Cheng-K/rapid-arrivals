import { BottomNav } from "./components/BottomNav.tsx";
import { Footer } from "./components/Footer.tsx";
import { Header } from "./components/Header.tsx";
import { OfflineNotice } from "./components/OfflineNotice.tsx";
import { useHashRoute } from "./routing.ts";
import { About } from "./screens/About.tsx";
import { FareCalculator } from "./screens/FareCalculator.tsx";
import { Home } from "./screens/Home.tsx";
import { LineDetail } from "./screens/LineDetail.tsx";
import { Lines } from "./screens/Lines.tsx";
import { StopDetail } from "./screens/StopDetail.tsx";

export function App() {
  const route = useHashRoute();

  return (
    <div className="app-shell">
      <Header />
      {(route.name === "home" || route.name === "stop") && <OfflineNotice />}
      {route.name === "home" && <Home />}
      {route.name === "about" && <About />}
      {route.name === "lines" && <Lines />}
      {route.name === "line" && <LineDetail key={route.id} lineId={route.id} />}
      {route.name === "stop" && <StopDetail stopId={route.id} />}
      {route.name === "fare" && (
        <FareCalculator
          key={`${route.from ?? ""}|${route.to ?? ""}`}
          from={route.from}
          to={route.to}
        />
      )}
      <Footer />
      <BottomNav route={route} />
    </div>
  );
}
