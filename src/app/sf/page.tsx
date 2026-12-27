import type { Metadata } from "next";
import MapApp from "@/components/MapApp";
import { getCity } from "@/lib/cities";

const city = getCity("sf");
export const metadata: Metadata = { title: city.title, description: city.description };

export default function SfPage() {
  return <MapApp key="sf" city={city} />;
}
