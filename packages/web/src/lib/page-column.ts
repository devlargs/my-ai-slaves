/**
 * The centred column every single-column page (Repos, Prompts, Settings, Account, Statistics, Running
 * Scripts) sits in. It widens on wide windows (1536 px) and again on ultrawide ones (1920 px) so a 34"
 * monitor isn't mostly empty space, while lines stay readable (ui-shell › "Page column on wide windows").
 */
export const pageColumn =
  "mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-5 lg:px-8 lg:py-8 2xl:max-w-6xl 3xl:max-w-[88rem]";
