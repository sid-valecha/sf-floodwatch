import MapApp from "@/components/MapApp";
import { getRegion } from "@/lib/cities/regions";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata(getRegion("south-bay"));

export default function RegionPage() {
  return <MapApp initialRegion="south-bay" />;
}
