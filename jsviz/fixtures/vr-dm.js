// Fixture pair modeling the VR/DM reference diagrams (the "before" and
// "after" images the language must prove stable across). Both documents
// share the exact same area tree (no track, map, or grid-dimension changes
// anywhere) — "after" only fills previously-empty grid cells in three
// leaves. This is the strongest form of the stability contract: every
// pre-existing box must render pixel-identically.

const node = (id, c, r, w, h, extra = {}) => ({ id, kind: "node", label: id, position: { c, r, w, h }, ...extra });
const outline = (id, c, r, w, h, label) => ({ id, kind: "outline", label, position: { c, r, w, h } });

function baseDoc() {
  return {
    dialect: "kaavando-dsl-architecture",
    dialectVersion: "1.0",
    title: "DM architecture",
    canvas: { width: 1500, height: 850 },
    area: {
      columns: ["230", "7fr", "3fr"],
      rows: ["1fr"],
      gap: 14,
      padding: 16,
      map: [["actors", "dm", "external"]],
      areas: {
        actors: { content: { layout: "grid", grid: { columns: 1, rows: 8, gap: 10 }, elements: [] } },
        dm: {
          frame: { kind: "outline", label: "DM" },
          padding: 14,
          gap: 14,
          columns: ["1fr", "1fr"],
          rows: ["1fr"],
          map: [["modulith", "integrations"]],
          areas: {
            modulith: {
              frame: { kind: "container", label: "Disruptions modulith" },
              padding: 12,
              content: {
                layout: "grid",
                grid: { columns: 4, rows: 5, gap: 10 },
                elements: [
                  node("apis", 0, 0, 1, 5),
                  node("metadata", 1, 0, 3, 1),
                  node("templates", 1, 1, 3, 1),
                  node("announcements", 1, 2, 3, 1),
                  node("disruptions", 1, 3, 3, 1),
                  node("incidents", 1, 4, 3, 1)
                ]
              }
            },
            integrations: { content: { layout: "grid", grid: { columns: 2, rows: 8, gap: 10 }, elements: [] } }
          }
        },
        external: { content: { layout: "grid", grid: { columns: 1, rows: 6, gap: 14 }, elements: [] } }
      }
    },
    connections: [
      { id: "apim-apis", from: { element: "apim", port: "right" }, to: { element: "apis", port: "left" } },
      { id: "announcements-lambda1", from: { element: "announcements", port: "right" }, to: { element: "lambda1", port: "left" } },
      { id: "disruptions-lambda2", from: { element: "disruptions", port: "right" }, to: { element: "lambda2", port: "left" } },
      { id: "lambda1-bus", from: { element: "lambda1", port: "right" }, to: { element: "bus", port: "left" } },
      { id: "lambda2-bus", from: { element: "lambda2", port: "right" }, to: { element: "bus", port: "left" } },
      { id: "bus-messagehub", from: { element: "bus", port: "right" }, to: { element: "messagehub", port: "left" } }
    ]
  };
}

// Elements present in BOTH before and after, at identical grid cells.
export const COMMON_ELEMENT_IDS = [
  "radalla", "apim",
  "apis", "metadata", "templates", "announcements", "disruptions", "incidents",
  "bus", "lambda1", "lambda2",
  "contentful", "dataplatform", "messagehub"
];

export function buildBefore() {
  const doc = baseDoc();
  doc.area.areas.actors.content.elements.push(
    node("radalla", 0, 0, 1, 1, { icon: "USER" }),
    node("apim", 0, 1, 1, 1, { icon: "APIM" })
  );
  doc.area.areas.dm.areas.integrations.content.elements.push(
    node("lambda1", 0, 3, 1, 1, { icon: "FN" }),
    node("lambda2", 0, 5, 1, 1, { icon: "FN" }),
    node("bus", 1, 3, 1, 2, { icon: "BUS" })
  );
  doc.area.areas.external.content.elements.push(
    outline("contentful", 0, 0, 1, 1, "Contentful (Radalla)"),
    outline("dataplatform", 0, 1, 1, 1, "DataPlatform"),
    outline("messagehub", 0, 2, 1, 1, "MessageHub")
  );
  return doc;
}

export function buildAfter() {
  const doc = buildBefore();
  // Fill previously-empty rows in the SAME grids — no dimension changes.
  doc.area.areas.actors.content.elements.push(
    node("vrAzureAd", 0, 2, 1, 1, { icon: "AD" }),
    node("matkalla", 0, 3, 1, 1, { icon: "USER" }),
    node("vrfi", 0, 4, 1, 1, { icon: "USER" }),
    node("akseli", 0, 5, 1, 1, { icon: "USER" }),
    node("forteActor", 0, 6, 1, 1, { icon: "USER" }),
    node("apim2", 0, 7, 1, 1, { icon: "APIM" })
  );
  doc.area.areas.dm.areas.integrations.content.elements.push(
    node("compensationService", 0, 0, 2, 1, { label: "Compensation service" }),
    node("trainApiLambda", 0, 7, 1, 1, { icon: "FN" }),
    node("channelHandler", 1, 6, 1, 1, { icon: "FN" })
  );
  doc.area.areas.external.content.elements.push(
    outline("inventory", 0, 3, 1, 1, "Inventory"),
    outline("forteSystem", 0, 4, 1, 1, "Forte")
  );
  return doc;
}
