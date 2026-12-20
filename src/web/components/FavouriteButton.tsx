import { FaHeart, FaRegHeart } from "react-icons/fa6";

interface Props {
  stopName: string;
  favourite: boolean;
  onToggle: () => void;
}

export function FavouriteButton({ stopName, favourite, onToggle }: Props) {
  return (
    <button
      className={favourite ? "icon-button favourite-on" : "icon-button"}
      type="button"
      aria-label={
        favourite
          ? `Remove ${stopName} from favourites`
          : `Add ${stopName} to favourites`
      }
      aria-pressed={favourite}
      onClick={onToggle}
    >
      {favourite ? (
        <FaHeart size={20} aria-hidden="true" />
      ) : (
        <FaRegHeart size={20} aria-hidden="true" />
      )}
    </button>
  );
}
