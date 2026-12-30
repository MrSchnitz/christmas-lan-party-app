import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { SERVER_API } from "../config/endpoints";
import { GameNoteType, LibraryGame } from "../models/types";

const enc = encodeURIComponent;

export const gamesApi = createApi({
  reducerPath: "gamesApi",
  baseQuery: fetchBaseQuery({ baseUrl: `${SERVER_API}/games` }),
  tagTypes: ["Library", "Notes"],
  endpoints: (builder) => ({
    getLibrary: builder.query<LibraryGame[], void>({
      query: () => `/library`,
      providesTags: ["Library"],
    }),
    getGameNotes: builder.query<GameNoteType[], void>({
      query: () => "/game-note",
      providesTags: ["Notes"],
    }),
    addGameNote: builder.mutation<boolean, { gameName: string; content: string }>({
      query: (body) => ({ url: "/game-note", method: "POST", body }),
      invalidatesTags: ["Notes"],
    }),
    updateGameNote: builder.mutation<boolean, { noteId: string; content: string }>({
      query: (body) => ({ url: "/game-note", method: "PUT", body }),
      invalidatesTags: ["Notes"],
    }),
    reorderGameNotes: builder.mutation<boolean, { gameName: string; ids: string[] }>({
      query: (body) => ({ url: "/game-note/order", method: "PUT", body }),
      // The list jumps to the new order at once and goes back if the server refuses.
      async onQueryStarted({ gameName, ids }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          gamesApi.util.updateQueryData("getGameNotes", undefined, (notes) => {
            const places = notes.map((note, index) => (note.gameName === gameName ? index : -1)).filter((index) => index >= 0);
            const ordered = places.map((index) => notes[index]).sort((a, b) => ids.indexOf(String(a.id)) - ids.indexOf(String(b.id)));
            places.forEach((index, i) => (notes[index] = ordered[i]));
          }),
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
      invalidatesTags: ["Notes"],
    }),
    deleteGameNote: builder.mutation<unknown, string>({
      query: (noteId) => ({ url: `/game-note?noteId=${enc(noteId)}`, method: "DELETE" }),
      invalidatesTags: ["Notes"],
    }),
    createFolder: builder.mutation<boolean, string>({
      query: (path) => ({ url: `/create-folder?path=${enc(path)}`, method: "PUT" }),
      invalidatesTags: ["Library"],
    }),
    deletePath: builder.mutation<boolean, string>({
      query: (path) => ({ url: `/delete?path=${enc(path)}`, method: "PUT" }),
      invalidatesTags: ["Library"],
    }),
    renameGame: builder.mutation<boolean, { from: string; to: string }>({
      query: (body) => ({ url: "/rename", method: "PUT", body }),
      invalidatesTags: ["Library", "Notes"],
    }),
  }),
  refetchOnFocus: true,
});

export const {
  useGetLibraryQuery,
  useGetGameNotesQuery,
  useAddGameNoteMutation,
  useUpdateGameNoteMutation,
  useReorderGameNotesMutation,
  useDeleteGameNoteMutation,
  useCreateFolderMutation,
  useDeletePathMutation,
  useRenameGameMutation,
} = gamesApi;

export const downloadUrl = (path: string) => `${SERVER_API}/games?path=${enc(path)}`;

/** Uploads one file with progress. `url` is a path under /games. */
export function uploadFile(url: string, file: File, onProgress?: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${SERVER_API}/games${url}`, true);
    xhr.upload.onprogress = (event) => onProgress?.(Math.round((event.loaded / event.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(String(xhr.status))));
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(formData);
  });
}

export const uploadToFolder = (folderPath: string, file: File, onProgress?: (percent: number) => void) =>
  uploadFile(`/upload?folderPath=${enc(folderPath)}`, file, onProgress);

export const uploadCover = (game: string, file: File) => uploadFile(`/cover?game=${enc(game)}`, file);
