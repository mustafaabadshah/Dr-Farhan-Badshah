// Pure Node ESM serverless endpoint for Admin Panel "Publish Live" via server-side GITHUB_PAT.
function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += typeof chunk === "string" ? chunk : chunk.toString("utf8");
      if (body.length > 2_000_000) {
        reject(new Error("Payload too large"));
        req.destroy?.();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, {
      success: false,
      message: "Method Not Allowed",
    });
  }

  try {
    const raw = req.body !== undefined ? req.body : await readRawBody(req);
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw || {};
    const {
      data,
      commitMessage = "chore(cms): update website content via Admin Panel",
      token,
    } = parsed;

    const activeToken = String(process.env.GITHUB_PAT || token || "").trim();
    if (!activeToken) {
      return sendJson(res, 401, {
        success: false,
        message: "No server GITHUB_PAT configured and no token provided.",
      });
    }

    if (!data || typeof data !== "object") {
      return sendJson(res, 400, {
        success: false,
        message: "Missing CMS data payload.",
      });
    }

    const repo = process.env.GITHUB_REPO || "mustafaabadshah/Dr-Farhan-Badshah";
    const filePath = "src/data/cms-data.json";
    const branches = ["master", "main"];
    const contentBase64 = Buffer.from(
      JSON.stringify(data, null, 2) + "\n",
      "utf8",
    ).toString("base64");

    const successfulBranches = [];
    let lastError = "";

    for (const branch of branches) {
      const getUrl = `https://api.github.com/repos/${repo}/contents/${filePath}?ref=${branch}`;
      const getRes = await fetch(getUrl, {
        headers: {
          Authorization: `Bearer ${activeToken}`,
          Accept: "application/vnd.github.v3+json",
          "User-Agent": "DocFolio-CMS",
        },
      });

      let sha;
      if (getRes.ok) {
        const fileInfo = await getRes.json();
        sha = fileInfo.sha;
      }

      const putUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;
      const putRes = await fetch(putUrl, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${activeToken}`,
          Accept: "application/vnd.github.v3+json",
          "Content-Type": "application/json",
          "User-Agent": "DocFolio-CMS",
        },
        body: JSON.stringify({
          message: commitMessage,
          content: contentBase64,
          branch,
          ...(sha ? { sha } : {}),
        }),
      });

      if (putRes.ok) {
        successfulBranches.push(branch);
      } else {
        const errData = await putRes.json().catch(() => ({}));
        lastError = errData.message || `GitHub HTTP ${putRes.status}`;
      }
    }

    if (successfulBranches.length > 0) {
      return sendJson(res, 200, {
        success: true,
        message: `Published to GitHub (${successfulBranches.join(", ")}). Live site updates in ~30s.`,
      });
    }

    return sendJson(res, 502, {
      success: false,
      message: `GitHub publish failed: ${lastError}`,
    });
  } catch (err) {
    return sendJson(res, 500, {
      success: false,
      message: err instanceof Error ? err.message : "Unexpected server error",
    });
  }
}
