import { Logins } from './logins.gts';

<template>
  {{! @glint-expect-error - route templates do not have typed @model }}
  <Logins @error={{@model.error}} />
</template>
