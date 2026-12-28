import { gamesApi } from "../services/gamesAPI";
import { SocketApiReducer, SocketApiReducerName } from "../services/SocketAPI";

export const reducers = {
  [gamesApi.reducerPath]: gamesApi.reducer,
  [SocketApiReducerName]: SocketApiReducer,
};

export const middlewares = [gamesApi.middleware];
