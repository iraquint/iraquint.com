/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      {
        source: "/resume",
        destination: "/assets/ira_quint_resume_november_2026.pdf",
        permanent: false,
      },
      // /train is retired; old shared links land on the track instead of a 404.
      { source: "/train", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
