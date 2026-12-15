import type { Metadata } from "next";
import { CourseCard } from "@/components/course-card";
import { getPublishedCourses } from "@/lib/courses";

export const metadata: Metadata = { title: "Free classes" };

export default async function FreeClassesPage() {
  const { courses, configured } = await getPublishedCourses();
  const freeCourses = courses.filter((course) => Number(course.price_inr) === 0);
  return <section className="section catalog-page"><div className="shell"><div className="page-intro"><span className="eyebrow">Open learning</span><h1>Begin with a <em>free class.</em></h1><p>Explore introductory courses you can join at no cost.</p></div>
    {freeCourses.length ? <div className="course-grid">{freeCourses.map((course) => <CourseCard course={course} key={course.id} />)}</div> : <div className="empty-catalog"><div className="empty-symbol" aria-hidden="true">✳</div><div><h2>{configured ? "Free classes are on their way" : "The free class library is getting ready"}</h2><p>{configured ? "There are no published free courses at the moment. Check again soon." : "Connect the academy database to publish free classes here."}</p></div></div>}
  </div></section>;
}
