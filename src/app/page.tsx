import MapApp from "@/components/MapApp";
import { getCity } from "@/lib/cities";

// `/` stays San Francisco (no redirect). Metadata comes from the root layout.
export default function Home() {
  return <MapApp key="sf" city={getCity("sf")} />;
}
