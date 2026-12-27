import type { Metadata } from "next";
import MapApp from "@/components/MapApp";
import { getCity } from "@/lib/cities";

const city = getCity("la");
export const metadata: Metadata = { title: city.title, description: city.description };

export default function LaPage() {
  return <MapApp key="la" city={city} />;
}
