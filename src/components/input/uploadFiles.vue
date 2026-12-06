<template>
  <div>
    <div class="d-flex align-items-center">
      <v-file-input
        v-model="file"
        :accept="accept"
        :label="label || $t('common.upload.label')"
        :prepend-icon="prepend_icon"
        :multiple="multiple"
        :counter="multiple"
        :show-size="show_size"
        :clearable="false"
        :disabled="uploading"
        @change="() => {if (auto_upload) upload()}"
        :hide-details = "!hide_progress"
      >
        <template v-if="multiple" v-slot:selection="{ fileNames }">
          <template v-for="(fileName, index) in fileNames" :key="fileName">
            <v-chip
              v-if="index < 8"
              class="me-2"
              :color="chip_color"
              size="small"
              label
            >
              {{ fileName }}
            </v-chip>
            <span
              v-else-if="index === 8"
              class="text-overline text-medium-emphasis mx-2"
            >
              {{ $t('common.upload.fileCount', {count: file.length - 8}) }}
            </span>
          </template>
        </template>
        <template #append>
          <v-btn
            @click="upload"
            v-if="!auto_upload && show_upload_button"
            :disabled="file.length === 0 && !this.uploading"
            :prepend-icon="multiple ? 'mdi-upload-multiple' : 'mdi-upload'"
          >
            {{ upload_button_text || $t('common.actions.upload') }}
          </v-btn>
        </template>
      </v-file-input>
    </div>
    <v-sheet v-if="!hide_progress && file_info.length > 0" :max-height="progress_box_max_height" width="100%" class="overflow-auto progress">
      <div v-for="item in file_info" :key="item.file_name">
        <h3>{{ item.file_name }}</h3>
        <div>
          <v-progress-linear
            v-model="item.progress.value"
            :color="item.progress.status === -1 ? 'error' : 'light-blue'"
            :height="progress_height"
            :striped="item.progress.status === 0"
          >
            <template v-slot:default="{ value }">
            <span v-if="item.progress.status === -1">
              {{ $t('common.upload.failed') }}
            </span>
              <span v-if="item.progress.status === 0">
              {{ Math.ceil(value) }} %
            </span>
              <span v-if="item.progress.status === 1">
              {{ $t('common.upload.completed') }}
            </span>
            </template>
          </v-progress-linear>
        </div>
      </div>
    </v-sheet>
  </div>
</template>

<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import message from "@/scripts/utils/message";
import asyncPool from 'tiny-async-pool';
import fileUtils from "@/scripts/utils/fileUtils";
import formDataUtils from "@/scripts/utils/formDataUtils";
import {
  completeS3UploadApi,
  mergeUploadedFileApi,
  prepareS3UploadApi,
  uploadFileChunkApi,
} from "@/shared/api/upload";

export default defineComponent({
  name: "uploadFiles",
  data() {
    return {
      uploading: false,
      file: [],
      file_info: [],
      upload_progress: [],
      success_count: 0,
      failure_count: 0,
    }
  },
  computed: {},
  props: {
    label: {
      type: String,
      default: ""
    },
    multiple: {
      type: Boolean,
      default: false
    },
    prepend_icon: {
      type: String,
      default: "$file",
    },
    accept: {
      type: String,
      default: "",
    },
    chip_color: {
      /**
       * 文件卡片颜色
       */
      type: String,
      default: "deep-purple-accent-4"
    },
    show_size: {
      /**
       * 显示要上传的文件大小
       */
      type: Boolean,
      default: true,
    },
    hide_progress: {
      type: Boolean,
      default: false
    },
    progress_height: {
      /**
       * 单条进度条高度
       */
      type: Number,
      default: 20
    },
    progress_box_max_height: {
      /**
       * 进度条盒子最大高度
       */
      type: Number,
      default: 200
    },
    auto_upload: {
      /**
       * 自动触发上传
       */
      type: Boolean,
      default: false
    },
    show_upload_button: {
      /**
       * 显示上传按钮
       */
      type: Boolean,
      default: true
    },
    upload_button_text: {
      type: String,
      default: ""
    },
    base_url: {
      /**
       * 上传基础URL(不带方法)
       */
      type: String,
      required: true
    },
    upload_path: {
      type: String,
      default: "upload"
    },
    merge_path: {
      type: String,
      default: "upload/merge"
    },
    presign_path: {
      type: String,
      default: "upload/presign"
    },
    complete_path: {
      type: String,
      default: "upload/complete"
    },
    upload_mode: {
      type: String,
      default: "chunk"
    },
    chunk_size: {
      /**
       * 上传文件块大小（MB）
       */
      type: Number,
      default: 2
    },
    threads: {
      /**
       * 上传线程数
       */
      type: Number,
      default: 8
    },
    start_callback: {
      type: Function,
      default: null
    },
    end_callback: {
      type: Function,
      default: null
    },
    success_callback: {
      type: Function,
      default: null
    }
  },
  methods: {
    async upload() {
      /**
       * 启动上传文件
       */
      if (this.uploading) return message.showWarning(this, this.$t('common.upload.uploadingWarning'));
      this.uploading = true
      this.file_info = []
      this.upload_progress = {}
      this.success_count = 0
      this.failure_count = 0
      const files = this.file
      if (this.start_callback) {this.start_callback()}
      files.forEach((file, index) => {
        this.file_info[index] = ({
          file_name: file.name,
          file_size: file.size,
          file_chunks: fileUtils.create_chunks(file, this.chunk_size * 1024 * 1024),
          progress: {
            uploaded_count: 0,
            value: 0,
            status: 0  // -1: 文件传输失败 0: 未完成 1: 已完成
          }
        })
      })

      if (this.upload_mode === "s3") {
        await this.uploadToS3(files)
        return
      }

      for (let i = 0; i < this.file_info.length; i++) {
        const file_info = this.file_info[i]
        file_info.chunk_hash_list = []
        const tasks = file_info.file_chunks.map((chunk, index) => {
          return {
            chunk: chunk,
            index: index
          }
        })
        for await (const result of asyncPool(this.threads, tasks, fileUtils.calculateChunkHash)) {
          const {hash, index} = result
          file_info.chunk_hash_list[index] = hash
          const formData = new FormData();
          formData.append("file", file_info.file_chunks[index])
          formData.append("index", index)
          formData.append("hash", hash)
          try {
            const upload_res = await uploadFileChunkApi(this.buildUploadUrl("upload"), formData)
            if (upload_res.status === 1) {
              this.handle_upload_progress(i)
              continue
            }
          } catch (e) {
            }

          this.handle_upload_error(i)
          break
        }
        if (file_info.progress.status !== 1) continue
        try {
          const upload_res = await mergeUploadedFileApi(this.buildUploadUrl("merge"), formDataUtils.new_form_data({
            file_name: file_info.file_name,
            chunk_count: file_info.file_chunks.length,
            chunk_hash_list: file_info.chunk_hash_list
          }))
          if (upload_res) {
            this.success_count += 1
            if (this.success_callback) {
              this.success_callback(upload_res.data)
            }
          }
        } catch (e) {
          this.handle_upload_error(i)
        }
      }
      this.uploading = false
      this.file = []
      if (this.failure_count !== 0) {
        message.showWarning(this, this.$t('common.upload.finishedWithFailures', {count: this.failure_count}))
        return
      }
      message.showSuccess(this, this.$t('common.upload.finished'))
      if (this.end_callback) {this.end_callback()}
    },
    async uploadToS3(files) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const file_info = this.file_info[i]
        try {
          const fileHash = await fileUtils.calculateFileSha256(
            file,
            this.chunk_size * 1024 * 1024,
            (ratio) => {
              file_info.progress.value = (ratio * 5).toFixed(1)
            }
          )
          const presignRes = await prepareS3UploadApi(this.buildUploadUrl("presign"), {
            file_name: file.name,
            hash: fileHash,
            size: file.size,
            content_type: file.type || "application/octet-stream"
          })
          const presignData = presignRes.data || {}
          if (!presignData.exists) {
            await this.putFileToS3(file, presignData.upload_url, i)
          } else {
            file_info.progress.value = 95
          }
          const completeRes = await completeS3UploadApi(this.buildUploadUrl("complete"), {
            file_name: file.name,
            hash: fileHash,
            size: file.size
          })
          file_info.progress.value = 100
          file_info.progress.status = 1
          this.success_count += 1
          if (this.success_callback) {
            this.success_callback(completeRes.data)
          }
        } catch (e) {
          this.handle_upload_error(i)
        }
      }
      this.uploading = false
      this.file = []
      if (this.failure_count !== 0) {
        message.showWarning(this, this.$t('common.upload.finishedWithFailures', {count: this.failure_count}))
      } else {
        message.showSuccess(this, this.$t('common.upload.finished'))
      }
      if (this.end_callback) {this.end_callback()}
    },
    putFileToS3(file, uploadUrl, file_index) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open("PUT", uploadUrl, true)
        xhr.upload.onprogress = (event) => {
          if (!event.lengthComputable) return
          const percent = 5 + (event.loaded / event.total) * 90
          this.file_info[file_index].progress.value = percent.toFixed(1)
        }
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve()
          } else {
            reject(new Error(this.$t('common.upload.s3Failed', {status: xhr.status})))
          }
        }
        xhr.onerror = () => reject(new Error(this.$t('common.upload.s3RequestFailed')))
        xhr.send(file)
      })
    },
    handle_upload_progress(file_index) {
      /**
       * 处理进度条
       */
      const file_info = this.file_info[file_index]
      let uploaded_count = this.file_info[file_index].progress.uploaded_count += 1
      const percentage = (uploaded_count / file_info.file_chunks.length) * 100
      file_info.progress.value = percentage.toFixed(1)
      if (percentage >= 100) file_info.progress.status = 1
    },
    handle_upload_error(file_index) {
      /**
       * 处理文件上传错误
       */
      const file_info = this.file_info[file_index]
      file_info.progress.status = -1
      this.failure_count += 1
    },
    buildUploadUrl(action) {
      const base = this.base_url.replace(/\/$/, "")
      const pathMap = {
        merge: this.merge_path,
        presign: this.presign_path,
        complete: this.complete_path,
      }
      const path = pathMap[action] || this.upload_path
      return `${base}/${path.replace(/^\//, "")}`
    }
  }
})
</script>

<style scoped>
.progress {
  margin-top: 15px;
}
</style>
