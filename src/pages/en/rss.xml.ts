import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { fetchPosts } from '@/utils/blog';

// Feed del blog inglese; quello italiano resta in /rss.xml.
export async function GET(context: APIContext) {
  const posts = await fetchPosts('en');

  return rss({
    title: 'LS Web Agency — Blog',
    description: 'SEO, web design, accessibility and digital marketing.',
    site: context.site ?? 'https://www.lswebagency.com',
    trailingSlash: false,
    items: posts.map((post) => ({
      link: `/${post.permalink}`,
      guid: `/${post.permalink}`,
      title: post.title,
      pubDate: post.publishDate,
      description: post.description ?? post.excerpt ?? '',
    })),
    customData: '<language>en-gb</language>',
  });
}
