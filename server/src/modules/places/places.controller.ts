import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/errors.js";

const BASE = "https://maps.googleapis.com/maps/api/place";

export async function autocomplete(req: Request, res: Response) {
  const key = env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new AppError("INTERNAL", 500, "Google Places API key is not configured.");

  const input = String(req.query.input ?? "").trim();
  if (!input) throw AppError.validation("input query parameter is required.");

  const params = new URLSearchParams({
    input,
    key,
    types: "address",
    components: "country:ca",
    language: "en",
  });

  const resp = await fetch(`${BASE}/autocomplete/json?${params}`);
  const data = (await resp.json()) as {
    predictions: Array<{
      place_id: string;
      description: string;
      structured_formatting: { main_text: string; secondary_text: string };
    }>;
    status: string;
  };

  if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    throw new AppError("INTERNAL", 500, `Places API error: ${data.status}`);
  }

  res.json({
    predictions: (data.predictions ?? []).map((p) => ({
      placeId: p.place_id,
      description: p.description,
      mainText: p.structured_formatting.main_text,
      secondaryText: p.structured_formatting.secondary_text,
    })),
  });
}

export async function placeDetails(req: Request, res: Response) {
  const key = env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new AppError("INTERNAL", 500, "Google Places API key is not configured.");

  const placeId = String(req.query.place_id ?? "").trim();
  if (!placeId) throw AppError.validation("place_id query parameter is required.");

  const params = new URLSearchParams({
    place_id: placeId,
    key,
    fields: "address_components,geometry,formatted_address",
  });

  const resp = await fetch(`${BASE}/details/json?${params}`);
  const data = (await resp.json()) as {
    result?: {
      formatted_address?: string;
      address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
      geometry?: { location: { lat: number; lng: number } };
    };
    status: string;
  };

  if (data.status !== "OK") {
    throw new AppError("INTERNAL", 500, `Places API error: ${data.status}`);
  }

  const r = data.result;
  const comp = (type: string) =>
    r?.address_components?.find((c) => c.types.includes(type));

  res.json({
    formattedAddress: r?.formatted_address ?? "",
    addressLine1: [comp("street_number")?.long_name, comp("route")?.long_name].filter(Boolean).join(" "),
    city: comp("locality")?.long_name ?? comp("sublocality")?.long_name ?? "",
    province: comp("administrative_area_level_1")?.short_name ?? "",
    postalCode: comp("postal_code")?.long_name ?? "",
    country: comp("country")?.short_name ?? "CA",
    latitude: r?.geometry?.location.lat ?? null,
    longitude: r?.geometry?.location.lng ?? null,
  });
}
