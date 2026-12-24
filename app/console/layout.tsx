// GitHub Pages cannot apply the server-side rewrite that maps /console/* to
// /admin/*. Keep the public console aliases under the same management shell.
export { default } from '@/app/admin/layout';
