import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import * as bingo from "./bingo";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";

const gameCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4,12}$/, "ゲームコードが不正です");

const hostToken = z.string().min(10).max(64);
const playerId = z.string().min(8).max(32);

export const appRouter = router({
  // all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  bingo: router({
    create: publicProcedure.mutation(() => bingo.createGame()),

    state: publicProcedure
      .input(z.object({ gameId: gameCode, hostToken: hostToken.optional() }))
      .query(({ input }) => bingo.getState(input.gameId, input.hostToken)),

    draw: publicProcedure
      .input(z.object({ gameId: gameCode, hostToken, number: z.number().int().min(1).max(75).optional() }))
      .mutation(({ input }) => bingo.drawNumber(input.gameId, input.hostToken, input.number)),

    reset: publicProcedure
      .input(z.object({ gameId: gameCode, hostToken }))
      .mutation(({ input }) => bingo.resetGame(input.gameId, input.hostToken)),

    join: publicProcedure
      .input(
        z.object({
          gameId: gameCode,
          name: z.string().trim().min(1, "名前を入力してください").max(30, "名前は30文字までです"),
          theme: z.string().min(1).max(32),
        })
      )
      .mutation(({ input }) => bingo.joinGame(input.gameId, input.name, input.theme)),

    me: publicProcedure
      .input(z.object({ gameId: gameCode, playerId }))
      .query(async ({ input }) => {
        const player = await bingo.getPlayer(input.gameId, input.playerId);
        if (!player) {
          throw new TRPCError({ code: "NOT_FOUND", message: "参加情報が見つかりません" });
        }
        return {
          id: player.id,
          name: player.name,
          theme: player.theme,
          card: player.card,
          marks: player.marks,
        };
      }),

    setMark: publicProcedure
      .input(
        z.object({
          gameId: gameCode,
          playerId,
          index: z.number().int().min(0).max(24),
        })
      )
      .mutation(({ input }) => bingo.setPlayerMark(input.gameId, input.playerId, input.index)),

    touch: publicProcedure
      .input(z.object({ gameId: gameCode, playerId }))
      .mutation(({ input }) => bingo.touchPlayer(input.gameId, input.playerId)),

    leave: publicProcedure
      .input(z.object({ gameId: gameCode, playerId }))
      .mutation(({ input }) => bingo.leaveGame(input.gameId, input.playerId)),
  }),
});

export type AppRouter = typeof appRouter;
