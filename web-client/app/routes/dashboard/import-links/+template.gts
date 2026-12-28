import { LinkImport } from './link-import.gts';

<template>
  {{! @glint-expect-error - route templates do not have typed @model }}
  <LinkImport @accountId={{@model.accountId}} @billing={{@model.billing}} @domains={{@model.domains}} />
</template>
