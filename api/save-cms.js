export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, message: "Method Not Allowed" });
  }

  try {
    const { data, commitMessage = "chore(cms): update website content via Admin Panel", token } =
      typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};

    const activeToken = (process.env.GITHUB_PAT || token || "").trim();
    if (!activeToken) {
      return res.status(401).json({
        success: false,
        message: "No server GITHUB_PAT configured and no token provided.",
      });
    }

    if (!data || typeof data !== "object") {
      return res.status(400).json({ success: false, message: "Missing CMS data payload." });
    }

    const repo = process.env.GITHUB_REPO || "mustafaabadshah/Dr-Farhan-Badshah";
    const filePath = "src/data/cms-data.json";
    const branches = ["master", "main"];
    const jsonString = JSON.stringify(data, null, 2) + "\n";
    const contentBase64 = Buffer.from(jsonString, "utf8").toString("base64");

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
      return res.status(200).json({
        success: true,
        message: `Published to GitHub (${successfulBranches.join(", ")}). Live site updates in ~30s.`,
      });
    }

    return res.status(502).json({
      success: false,
      message: `GitHub publish failed: ${lastError}`,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "Unexpected server error",
    });
  }
}
