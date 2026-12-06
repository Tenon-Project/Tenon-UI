import axios from "@/shared/api/http";

function search_tag(tag_name: string) {
  return axios.get("/api/nodes/tags/search", {params: {tag: tag_name}})
}

export default {search_tag}
