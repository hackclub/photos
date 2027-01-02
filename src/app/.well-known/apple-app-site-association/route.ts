/** Lets iPhones open our links in the app. Apple reads this, not people. */
export function GET() {
  const team = process.env.APNS_TEAM_ID;
  const components = ["/events/*", "/series/*", "/users/*", "/map"].map(
    (path) => ({ "/": path }),
  );
  return Response.json({
    applinks: {
      details: team
        ? [{ appIDs: [`${team}.com.hackclub.photos`], components }]
        : [],
    },
  });
}
