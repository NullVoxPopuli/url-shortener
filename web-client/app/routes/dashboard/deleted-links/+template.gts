import { DeletedLinks } from './deleted-links.gts';

<template>
  {{! @glint-expect-error - route templates do not have typed @model }}
  <DeletedLinks @accountId={{@model.accountId}} @links={{@model.links}} />
</template>
