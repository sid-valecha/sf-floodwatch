import MapApp from "@/components/MapApp";
import { getRegion } from "@/lib/cities/regions";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata(getRegion("peninsula"));

export default function RegionPage() {
  return <MapApp initialRegion="peninsula" />;
}
