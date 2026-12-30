import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { Webhook } from "svix";

interface ClerkWebhookEvent {
  type: string;
  data: {
    id?: string;
    [key: string]: unknown;
  };
}

export async function POST(request: Request) {
  const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[webhooks/clerk] CLERK_WEBHOOK_SECRET is not configured.");
    return NextResponse.json(
      { error: "Webhook secret is not configured" },
      { status: 500 }
    );
  }

  const headerPayload = await headers();
  const svixId = headerPayload.get("svix-id");
  const svixTimestamp = headerPayload.get("svix-timestamp");
  const svixSignature = headerPayload.get("svix-signature");

  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json(
      { error: "Missing Svix signature headers" },
      { status: 400 }
    );
  }

  const payload = await request.text();
  const wh = new Webhook(webhookSecret);

  let event: ClerkWebhookEvent;
  try {
    event = wh.verify(payload, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as unknown as ClerkWebhookEvent;
  } catch (err) {
    console.warn("[webhooks/clerk] Invalid webhook signature:", err);
    return NextResponse.json(
      { error: "Invalid webhook signature" },
      { status: 400 }
    );
  }

  switch (event.type) {
    case "user.created":
    case "user.updated":
    case "user.deleted":
      console.info(`[webhooks/clerk] Verified event ${event.type} for ${event.data?.id ?? "unknown"}`);
      break;
    default:
      break;
  }

  return NextResponse.json({ received: true, type: event.type }, { status: 200 });
}
