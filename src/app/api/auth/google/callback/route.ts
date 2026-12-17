import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { startAccountSession } from "@/lib/accounts";
import { prisma } from "@/lib/prisma";

const OAUTH_STATE_COOKIE = "teammedici_google_state";

function appOrigin(request: Request) {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  return new URL(request.url).origin;
}

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export async function GET(request: Request) {
  const origin = appOrigin(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  const store = await cookies();
  const savedState = store.get(OAUTH_STATE_COOKIE)?.value;
  store.delete(OAUTH_STATE_COOKIE);

  if (oauthError) {
    return Response.redirect(`${origin}/?auth_error=google_cancelled`, 302);
  }

  if (!code || !state || !savedState || !safeEqual(state, savedState)) {
    return Response.redirect(`${origin}/?auth_error=google_invalid_state`, 302);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return Response.redirect(`${origin}/?auth_error=google_unconfigured`, 302);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return Response.redirect(`${origin}/?auth_error=google_failed`, 302);
    }

    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) {
      return Response.redirect(`${origin}/?auth_error=google_failed`, 302);
    }

    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!userRes.ok) {
      return Response.redirect(`${origin}/?auth_error=google_failed`, 302);
    }

    const profile = (await userRes.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    const email = profile.email?.trim().toLowerCase();
    if (!email || !profile.email_verified) {
      return Response.redirect(`${origin}/?auth_error=google_unverified`, 302);
    }

    const displayName = (profile.name?.trim() || email.split("@")[0]).slice(0, 80);
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, avatarUrl: true, emailVerifiedAt: true },
    });

    let userId: string;
    if (existing) {
      userId = existing.id;
      const updates: { avatarUrl?: string; emailVerifiedAt?: Date; passwordHash?: null; name?: string } = {};
      if (!existing.avatarUrl && profile.picture) updates.avatarUrl = profile.picture;
      if (!existing.emailVerifiedAt) {
        // Close pre-account takeover: drop any unverified password before claiming via verified Google account
        updates.emailVerifiedAt = new Date();
        updates.passwordHash = null;
        updates.name = displayName;
      }
      if (Object.keys(updates).length) {
        await prisma.user.update({ where: { id: existing.id }, data: updates });
      }
    } else {
      const created = await prisma.user.create({
        data: {
          email,
          name: displayName,
          avatarUrl: profile.picture ?? null,
          passwordHash: null,
          emailVerifiedAt: new Date(),
        },
        select: { id: true },
      });
      userId = created.id;
    }

    await startAccountSession(userId);
    return Response.redirect(`${origin}/`, 302);
  } catch (error) {
    console.error("Google OAuth callback failed", error instanceof Error ? error.name : typeof error);
    return Response.redirect(`${origin}/?auth_error=google_failed`, 302);
  }
}
