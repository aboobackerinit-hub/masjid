import type { Metadata } from "next";
import Link from "next/link";
import { getPublishedStudyMaterials, getVideoEmbedUrl } from "@/lib/courses";

export const metadata: Metadata = { title: "Study materials" };
export const dynamic = "force-dynamic";

export default async function StudyMaterialsPage() {
  const { materials: rawMaterials, configured } = await getPublishedStudyMaterials();
  const materials = rawMaterials.filter((item) => !item.course_id);

  return <section className="section"><div className="shell">
    <div className="page-intro"><span className="eyebrow">A library to return to</span><h1>Study materials for <em>your journey.</em></h1><p>Find supporting PDFs, recorded lessons, and academic resources published by our team.</p></div>
    {materials.length ? <div className="materials-grid">
      {materials.map((item) => {
        const videoEmbed = getVideoEmbedUrl(item.video_url);
        return <article className="material-card" key={item.id}>
          <span className="eyebrow">{item.kind.toUpperCase()}{item.category_name ? " · " + item.category_name : ""}{item.course_title ? " · " + item.course_title : ""}</span>
          <h2>{item.title}</h2>
          {item.description && <p>{item.description}</p>}
          {videoEmbed?.type === "iframe" && <div className="video-frame video-frame-sm"><iframe src={videoEmbed.src} title={item.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div>}
          {videoEmbed?.type === "video" && <video className="video-player" controls src={videoEmbed.src} />}
          <div className="media-links-row">
            {item.pdf_url && <a className="button button-primary" href={item.pdf_url} target="_blank" rel="noreferrer">Open PDF <span aria-hidden="true">↗</span></a>}
            {videoEmbed?.type === "link" && <a className="button button-outline" href={videoEmbed.src} target="_blank" rel="noreferrer">Watch video <span aria-hidden="true">↗</span></a>}
          </div>
        </article>;
      })}
    </div> : <div className="empty-catalog resource-empty"><div className="empty-symbol" aria-hidden="true">▤</div><div><h2>{configured ? "No study materials published yet" : "Resource library is being prepared"}</h2><p>{configured ? "PDFs and recorded lessons added by the academy manager will appear here." : "PDF and video materials will appear here once Firebase server access is connected."}</p></div><Link className="button button-outline" href="/courses">Explore courses <span aria-hidden="true">→</span></Link></div>}
  </div></section>;
}
