import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

export const FAVOURITES_KEY = "my-public-tracker:favourites";

interface FavouritesContextValue {
  favourites: string[];
  isFavourite: (stopId: string) => boolean;
  toggleFavourite: (stopId: string) => void;
}

const FavouritesContext = createContext<FavouritesContextValue | undefined>(
  undefined,
);

export function FavouritesProvider({ children }: { children: ReactNode }) {
  const [favourites, setFavourites] = useState<string[]>(readStored);

  useEffect(() => {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(favourites));
  }, [favourites]);

  const toggleFavourite = (stopId: string) => {
    setFavourites((current) =>
      current.includes(stopId)
        ? current.filter((id) => id !== stopId)
        : [...current, stopId],
    );
  };

  return (
    <FavouritesContext.Provider
      value={{
        favourites,
        isFavourite: (stopId) => favourites.includes(stopId),
        toggleFavourite,
      }}
    >
      {children}
    </FavouritesContext.Provider>
  );
}

export function useFavourites(): FavouritesContextValue {
  const value = useContext(FavouritesContext);
  if (!value) {
    throw new Error("useFavourites must be used inside FavouritesProvider");
  }

  return value;
}

function readStored(): string[] {
  try {
    const raw = localStorage.getItem(FAVOURITES_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "string")
      ? parsed
      : [];
  } catch {
    return [];
  }
}
