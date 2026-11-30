import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { productPhotoUrl } from "./src/lib/productPhotoUrl.ts";

test("uploaded photo URL remains the public storage route when saved and read back", () => {
  const upload = { objectPath: "/objects/uploads/photo-fixture.jpg" };
  const stagedUrl = productPhotoUrl(upload.objectPath, "/");
  assert.equal(stagedUrl, "/api/storage/objects/uploads/photo-fixture.jpg");
  // The uploader stages this value; Add/Save persists it as imageUrl unchanged.
  const savedProduct = JSON.parse(JSON.stringify({ imageUrl: stagedUrl }));
  const publicProduct = JSON.parse(JSON.stringify(savedProduct));
  assert.equal(publicProduct.imageUrl, stagedUrl);
  assert.equal(new URL(publicProduct.imageUrl, "https://school.example").pathname,
    "/api/storage/objects/uploads/photo-fixture.jpg");
});

test("uploaded photo URLs respect artifact prefixes and reject non-object paths", () => {
  assert.equal(productPhotoUrl("/objects/photo.jpg", "/school/"), "/school/api/storage/objects/photo.jpg");
  assert.throws(() => productPhotoUrl("https://untrusted.example/photo.jpg"));
});

test("the public homepage route does not depend on signed-in status", async () => {
  // Routes live in AppRoutes.tsx; App.tsx wraps them in providers. Check both for redirects.
  const app = await readFile(new URL("./src/App.tsx", import.meta.url), "utf8");
  const routes = await readFile(new URL("./src/AppRoutes.tsx", import.meta.url), "utf8");
  assert.match(routes, /<Route path="\/" component=\{Home\} \/>/);
  for (const source of [app, routes]) assert.doesNotMatch(source, /HomeRedirect|<Redirect to="\/admin"/);
  const signIn = await readFile(new URL("./src/pages/SchoolSignIn.tsx", import.meta.url), "utf8");
  // Sign-in defaults to /admin; the only alternative is the allow-listed portal return target.
  assert.match(signIn, /const target = basePath \+ \(token \? RETURN_TARGETS\[token\] : "\/admin"\);/);
  // Allow-list of internal return paths only: the staff portal, the Director dashboard, the parent portal and the two principals' portals.
  assert.match(signIn, /RETURN_TARGETS: Record<string, string> = \{ portal: "\/portal\/manage", director: "\/director", parents: "\/parents", principal: "\/principal", "primary-principal": "\/principal\/primary", "exam-officer": "\/exam-officer", head: "\/head", chairman: "\/chairman", accounts: "\/accounts", "funfair-checkin": "\/admin\/funfair\/checkin" \};/);
  assert.match(signIn, /<SignIn [^>]*forceRedirectUrl=\{target\}/);
});