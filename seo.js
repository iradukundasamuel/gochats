// Search engine support: robots.txt, sitemap.xml and a title/description for each public page.
const fs = require("fs");
const path = require("path");
const { sitemapXml } = require("./sitemap");

// Public website address, from SITE_URL (never from the request's Host header).
const SITE = new URL(process.env.SITE_URL || "https://gochati.onrender.com").origin;

// The only pages that should appear on Google.
const PAGES = {
    "/": {
        title: "GoChat – Chat App to Message Friends and Share Status",
        description: "GoChat is a chat app for messaging friends, sharing photos, posting status updates and following people. Create an account and start talking."
    },
    "/install": {
        title: "Get the GoChat App – Android, iPhone, Windows, Mac and Linux",
        description: "Install GoChat on your phone, tablet or computer. It opens in its own window and needs no app store."
    }
};

function head(url) {
    const page = PAGES[url];
    const data = {
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "GoChat",
        url: `${SITE}/`,
        publisher: { "@type": "Organization", name: "Goprin Technologies", logo: `${SITE}/icon-512.png` }
    };
    return [
        `<link rel="canonical" href="${SITE}${url}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:site_name" content="GoChat" />`,
        `<meta property="og:title" content="${page.title}" />`,
        `<meta property="og:description" content="${page.description}" />`,
        `<meta property="og:url" content="${SITE}${url}" />`,
        `<meta property="og:image" content="${SITE}/icon-512.png" />`,
        `<meta name="twitter:card" content="summary" />`,
        url === "/" ? `<script type="application/ld+json">${JSON.stringify(data)}</script>` : ""
    ].filter(Boolean).join("\n    ");
}

function render(html, url) {
    const page = PAGES[url];
    return html
        .replace(/<title>[^<]*<\/title>/, () => `<title>${page.title}</title>`)
        .replace(/(<meta name="description" content=")[^"]*/, (m, start) => start + page.description)
        .replace(/<!-- seo:start -->[\s\S]*?<!-- seo:end -->/, () => head(url));
}

// Call before express.static so these win over files with the same name.
function files(app) {
    app.get("/robots.txt", (req, res) => res.type("text/plain").send(`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`));
    app.get("/sitemap.xml", (req, res) => res.type("application/xml").send(sitemapXml(SITE)));
}

// Call after express.static. Sends the React app for every page address.
function pages(app, dist) {
    const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
    app.get(/^\/(?!api|uploads).*/, (req, res) => {
        const url = req.path === "/index.html" ? "/" : req.path.replace(/(.)\/+$/, "$1");
        if (Object.hasOwn(PAGES, url)) return res.type("html").send(render(html, url));
        res.set("X-Robots-Tag", "noindex").type("html").send(html); // login, signup, private pages
    });
}

module.exports = { files, pages };
