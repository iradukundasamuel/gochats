function sitemapXml(siteUrl) {
    const url = new URL(siteUrl);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid SITE_URL');
    const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    const pages = ['/', '/install'];
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + pages.map(p => `  <url><loc>${escape(new URL(p, url.origin).href)}</loc></url>`).join('\n') + '\n</urlset>\n';
}
module.exports = { sitemapXml };
