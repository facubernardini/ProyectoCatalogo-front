import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment.dev';
import { ActualizarBannerRequest, BannerAdminDTO, CrearBannerRequest, ReordenarBannersRequest } from '../models/banner.model';

@Injectable({ providedIn: 'root' })
export class BannersServiceBackend {
	private http = inject(HttpClient);
	private API_URL = environment.apiUrl;

	// -- GET --
	getBannersAdmin(catalogoId: number): Observable<BannerAdminDTO[]> {
		return this.http.get<BannerAdminDTO[]>(`${this.API_URL}/seller/banners/${catalogoId}`);
	}

	// -- POST --
	createBanner(catalogoId: number, banner: CrearBannerRequest): Observable<BannerAdminDTO> {
		return this.http.post<BannerAdminDTO>(`${this.API_URL}/seller/banners/${catalogoId}`, banner);
	}

	// -- PATCH --
	updateBanner(
		catalogoId: number,
		bannerId: number,
		bannerActualizado: ActualizarBannerRequest
	): Observable<BannerAdminDTO> {
		return this.http.patch<BannerAdminDTO>(
			`${this.API_URL}/seller/banners/${catalogoId}/${bannerId}`,
			bannerActualizado
		);
	}

	reordenarBanners(catalogoId: number, bannerIds: number[]): Observable<{ message: string }> {
		const payload: ReordenarBannersRequest = { bannerIds };
		return this.http.patch<{ message: string }>(
			`${this.API_URL}/seller/banners/${catalogoId}/reordenar`,
			payload
		);
	}

	// -- DELETE --
	deleteBanner(catalogoId: number, bannerId: number): Observable<{ message: string }> {
		return this.http.delete<{ message: string }>(`${this.API_URL}/seller/banners/${catalogoId}/${bannerId}`);
	}

	// -- UPLOAD --
	uploadImagen(file: File, catalogoId: number): Observable<{ url: string }> {
		const formData = new FormData();
		formData.append('catalogoId', catalogoId.toString());
		formData.append('imagen', file);

		return this.http.post<{ url: string }>(`${this.API_URL}/seller/banners/upload-imagen`, formData);
	}
}