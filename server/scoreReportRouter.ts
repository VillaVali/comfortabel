import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";
import type { TrpcContext } from "./context";
import { scoreReportDb, quoteScoreReport, downloadScoreReport } from "./scoreReport";

const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });
const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user?.isActive) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { ...ctx, user: ctx.user } });
});
const id = z.number().int().positive();
const base = z.object({ propertyId: id, inspectionId: id });
const hash = z.string().regex(/^[a-f0-9]{64}$/i);
const requestId = z.string().uuid();

export const scoreReportRouter = t.router({
  quote: protectedProcedure.input(base).query(async ({ ctx, input }) => quoteScoreReport(await scoreReportDb(), ctx.user, input.propertyId, input.inspectionId)),
  download: protectedProcedure.input(base.extend({ sourceHash: hash, requestId, confirmedCredits: z.literal(4) })).mutation(async ({ ctx, input }) => downloadScoreReport(await scoreReportDb(), ctx.user, input)),
});
