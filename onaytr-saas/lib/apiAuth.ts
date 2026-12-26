import prisma from "@/lib/db";

/**
 * Validates the API Request by checking:
 *  1) Authorization: Bearer <token>
 *  2) x-api-key: <token>
 *  3) ?apiToken=<token> query parameter
 * Returns the verified active user object, or null if authentication fails.
 */
export async function authenticateApiRequest(req: Request) {
  try {
    let token = "";

    const authHeader = req.headers.get("authorization");
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      token = authHeader.substring(7).trim();
    }

    if (!token) {
      const xApiKey = req.headers.get("x-api-key");
      if (xApiKey) {
        token = xApiKey.trim();
      }
    }

    if (!token) {
      const { searchParams } = new URL(req.url);
      token = (searchParams.get("apiToken") || "").trim();
    }

    if (!token) {
      return null;
    }

    const user = await prisma.user.findUnique({
      where: { apiToken: token },
      select: {
        id: true,
        email: true,
        balance: true,
        role: true,
        tierLevel: true,
        autoFallback: true,
        isBanned: true,
      },
    });

    if (!user || user.isBanned) {
      return null;
    }

    return user;
  } catch (error) {
    console.error("authenticateApiRequest Error:", error);
    return null;
  }
}
