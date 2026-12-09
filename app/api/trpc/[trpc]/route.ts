// The unreleased mobile API is disabled. Do not import its router or auth
// context here: neither queries nor mutations should execute.
const handler = () =>
  Response.json(
    { error: "The mobile tRPC API is disabled." },
    {
      status: 410,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );

export { handler as GET, handler as POST };
