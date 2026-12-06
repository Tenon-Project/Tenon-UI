<script setup lang="ts">
</script>

<template>
  <section class="sm-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon size="26">mdi-information-outline</v-icon>
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('about.title') }}</h1>
        </div>
      </div>
    </header>

    <section class="sm-panel">
      <div class="sm-panel__body">
      <div class="about">
        <p>
          {{ $t('about.intro') }}
        </p>
        <dl>
          <dd>
            {{ $t('about.backendTitle') }}
          </dd>
          <dt>
            {{ $t('about.backendText') }}
          </dt>
          <dd>{{ $t('about.frontendTitle') }}</dd>
          <dt>
            {{ $t('about.frontendText') }}
          </dt>
          <dd>{{ $t('about.platformTitle') }}</dd>
          <dt>
            {{ $t('about.platformText') }}
          </dt>
        </dl>
        <br/>
        <p>
          Copyright &copy; <a href="https://github.com/infinite-superstring">Infinite Superstring</a>
        </p>
      </div>
      </div>
    </section>
  </section>
</template>

<style scoped>
.about {
  text-indent: 2em;
}
</style>
