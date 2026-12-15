import { redirect } from "next/navigation";

export default function MentorLoginPage() {
  redirect("/login?role=mentor&next=%2Fportal%2Fmentoring");
}
