import { createFileRoute } from "@tanstack/react-router";
import { ExpensesView } from "@/components/expenses-view";

export const Route = createFileRoute("/_app/despesas")({
  component: ExpensesView,
});
