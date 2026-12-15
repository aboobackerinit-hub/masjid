import { redirect } from "next/navigation";

export default function TutorLoginPage() {
  redirect("/login?role=tutor&next=%2Fportal%2Fteaching");
}
