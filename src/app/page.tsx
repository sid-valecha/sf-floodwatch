import MapApp from "@/components/MapApp";

// `/` is the whole Bay. Metadata comes from the root layout.
export default function Home() {
  return <MapApp initialRegion="bay" />;
}
