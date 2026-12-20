import { Footer } from "./components/Footer.tsx";
import { Header } from "./components/Header.tsx";
import { OfflineNotice } from "./components/OfflineNotice.tsx";
import { useHashRoute } from "./routing.ts";
import { About } from "./screens/About.tsx";
import { Home } from "./screens/Home.tsx";
import { Search } from "./screens/Search.tsx";
import { StopDetail } from "./screens/StopDetail.tsx";

export function App() {
  const route = useHashRoute();

  return (
    <div className="app-shell">
      <Header />
      {(route.name === "home" || route.name === "stop") && <OfflineNotice />}
      {route.name === "home" && <Home />}
      {route.name === "search" && <Search />}
      {route.name === "about" && <About />}
      {route.name === "stop" && <StopDetail stopId={route.id} />}
      <Footer />
    </div>
  );
}
